const { chromium } = require("playwright");
const { execSync } = require("child_process");
const path = require("path");
const fs = require("fs");
const os = require("os");

const USER_DATA_DIR = path.join(__dirname, "..", "browser-data");

let browserContext = null;
let activePage = null;
let isOnDoordash = false;
let xvfbProcess = null;

function ensureDisplay() {
  if (os.platform() === "darwin") return;
  if (process.env.DISPLAY) return;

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

// Kill any stale Chromium processes using our profile and clean lock files
function cleanStaleLocks() {
  const lockFile = path.join(USER_DATA_DIR, "SingletonLock");
  const socketFile = path.join(USER_DATA_DIR, "SingletonSocket");
  const cookieLock = path.join(USER_DATA_DIR, "SingletonCookie");

  // Try to kill any orphaned Chromium processes using our data dir
  try {
    const cmd = os.platform() === "darwin"
      ? `ps aux | grep '[c]hrome.*${USER_DATA_DIR}' | awk '{print $2}'`
      : `ps aux | grep '[c]hrome.*${USER_DATA_DIR}' | awk '{print $2}'`;
    const pids = execSync(cmd, { encoding: "utf-8" }).trim().split("\n").filter(Boolean);
    for (const pid of pids) {
      try { process.kill(parseInt(pid), "SIGKILL"); } catch {}
    }
  } catch {}

  // Remove stale lock files
  for (const f of [lockFile, socketFile, cookieLock]) {
    try { fs.unlinkSync(f); } catch {}
  }
}

async function getBrowser() {
  if (browserContext) {
    // Verify the browser is still alive
    try {
      await activePage.evaluate(() => true);
      return browserContext;
    } catch {
      // Browser died — clean up and relaunch
      browserContext = null;
      activePage = null;
      isOnDoordash = false;
    }
  }

  ensureDisplay();
  cleanStaleLocks();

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
