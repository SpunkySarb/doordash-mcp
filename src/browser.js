const { chromium } = require("playwright");
const { execSync } = require("child_process");
const path = require("path");
const os = require("os");

const USER_DATA_DIR = path.join(__dirname, "..", "browser-data");

let browserContext = null;
let activePage = null;
let isOnDoordash = false;
let xvfbProcess = null;

function ensureDisplay() {
  if (os.platform() === "darwin") return;
  if (process.env.DISPLAY) return;

  // Linux without display — start our own Xvfb (no auth)
  const displayNum = 50 + Math.floor(Math.random() * 49);
  const display = `:${displayNum}`;

  try {
    const { spawn } = require("child_process");
    xvfbProcess = spawn("Xvfb", [display, "-screen", "0", "1280x900x24", "-ac"], {
      stdio: "ignore",
      detached: true,
    });
    xvfbProcess.unref();
    execSync("sleep 1");
    process.env.DISPLAY = display;
  } catch {}
}

async function getBrowser() {
  if (browserContext) return browserContext;

  ensureDisplay();

  const hasDisplay = os.platform() === "darwin" || !!process.env.DISPLAY;

  browserContext = await chromium.launchPersistentContext(USER_DATA_DIR, {
    headless: !hasDisplay,
    viewport: { width: 1280, height: 900 },
    args: [
      "--disable-blink-features=AutomationControlled",
      "--no-first-run",
      "--no-default-browser-check",
      "--no-sandbox",
      ...(hasDisplay && os.platform() !== "darwin"
        ? []
        : ["--window-position=-32000,-32000", "--window-size=1,1"]),
    ],
  });

  activePage = browserContext.pages()[0] || (await browserContext.newPage());
  isOnDoordash = false;
  return browserContext;
}

async function getPage() {
  await getBrowser();
  return activePage;
}

async function ensureOnDoordash() {
  const page = await getPage();
  if (!isOnDoordash || !page.url().includes("doordash.com")) {
    await page.goto("https://www.doordash.com/", {
      waitUntil: "domcontentloaded",
      timeout: 15000,
    });
    await page.waitForTimeout(2000);
    isOnDoordash = true;
  }
  return page;
}

async function graphql(operationName, query, variables = {}) {
  const page = await ensureOnDoordash();

  const result = await page.evaluate(
    async ({ operationName, query, variables }) => {
      const res = await fetch(
        `/graphql/${operationName}?operation=${operationName}`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ operationName, variables, query }),
        }
      );
      return { status: res.status, body: await res.json() };
    },
    { operationName, query, variables }
  );

  if (result.status !== 200) {
    throw new Error(`GraphQL ${operationName} failed: ${result.status}`);
  }

  return result.body;
}

async function closeBrowser() {
  if (browserContext) {
    await browserContext.close();
    browserContext = null;
    activePage = null;
    isOnDoordash = false;
  }
  if (xvfbProcess) {
    xvfbProcess.kill();
    xvfbProcess = null;
  }
}

module.exports = { getBrowser, getPage, graphql, closeBrowser, ensureOnDoordash };
