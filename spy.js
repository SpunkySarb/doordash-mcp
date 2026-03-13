// Traffic spy — browse DoorDash normally while this logs all API calls
// Useful for discovering new endpoints or debugging
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const LOGS_DIR = path.join(__dirname, "logs");
const USER_DATA_DIR = path.join(__dirname, "browser-data");
const API_LOG = path.join(LOGS_DIR, "api-calls.jsonl");
const PAGES_LOG = path.join(LOGS_DIR, "pages-visited.jsonl");

const INTERESTING_PATTERNS = ["/api/", "/graphql", "/v2/", "/v1/", "consumer-api"];
const SKIP_PATTERNS = [".js", ".css", ".png", ".jpg", ".svg", ".woff", ".gif", "google", "facebook", "sentry", "segment", "analytics", "doubleclick", "branch.io", "braze", "optimizely", "datadoghq"];

fs.mkdirSync(LOGS_DIR, { recursive: true });
fs.mkdirSync(USER_DATA_DIR, { recursive: true });

function isInteresting(url) {
  const lower = url.toLowerCase();
  if (SKIP_PATTERNS.some((p) => lower.includes(p))) return false;
  if (INTERESTING_PATTERNS.some((p) => lower.includes(p))) return true;
  if (lower.includes("doordash.com")) return true;
  return false;
}

function truncateBody(body, maxLen = 5000) {
  if (!body) return null;
  const str = typeof body === "string" ? body : JSON.stringify(body);
  return str.length <= maxLen ? str : str.slice(0, maxLen) + `... [TRUNCATED]`;
}

function appendLog(file, data) {
  fs.appendFileSync(file, JSON.stringify(data) + "\n");
}

async function main() {
  console.log("Launching browser — browse DoorDash normally.");
  console.log(`Logs: ${LOGS_DIR}`);
  console.log("Close browser or Ctrl+C to stop.\n");

  const context = await chromium.launchPersistentContext(USER_DATA_DIR, {
    headless: false,
    viewport: { width: 1280, height: 900 },
    args: ["--disable-blink-features=AutomationControlled"],
  });

  function setupPage(page) {
    page.on("request", async (request) => {
      const url = request.url();
      if (!isInteresting(url)) return;
      appendLog(API_LOG, {
        timestamp: new Date().toISOString(), type: "REQUEST",
        method: request.method(), url, headers: request.headers(),
        postData: truncateBody(request.postData()),
      });
      console.log(`>> ${request.method()} ${url.slice(0, 120)}`);
    });

    page.on("response", async (response) => {
      const url = response.url();
      if (!isInteresting(url)) return;
      let body = null;
      try {
        const ct = response.headers()["content-type"] || "";
        if (ct.includes("json")) body = truncateBody(await response.text());
      } catch {}
      appendLog(API_LOG, {
        timestamp: new Date().toISOString(), type: "RESPONSE",
        status: response.status(), url, headers: response.headers(), body,
      });
      console.log(`<< ${response.status()} ${url.slice(0, 120)}`);
    });

    page.on("load", () => {
      const url = page.url();
      if (url.includes("doordash")) {
        appendLog(PAGES_LOG, { timestamp: new Date().toISOString(), url });
        console.log(`\n=== PAGE: ${url} ===\n`);
      }
    });
  }

  for (const page of context.pages()) setupPage(page);
  context.on("page", (page) => setupPage(page));

  const page = context.pages()[0] || (await context.newPage());
  await page.goto("https://www.doordash.com");

  await new Promise((resolve) => {
    context.on("close", resolve);
    process.on("SIGINT", async () => { await context.close(); resolve(); });
  });

  console.log(`\nLogs saved to ${LOGS_DIR}`);
}

main().catch(console.error);
