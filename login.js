const { chromium } = require("playwright");
const { execSync } = require("child_process");
const path = require("path");
const os = require("os");
const readline = require("readline");
const { EMAIL, CLIENT_ID } = require("./src/config");

const USER_DATA_DIR = path.join(__dirname, "browser-data");

function ask(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((r) => rl.question(question, (a) => { rl.close(); r(a.trim()); }));
}

async function main() {
  if (os.platform() === "linux" && !process.env.DISPLAY) {
    console.log("Starting virtual display...");
    const { spawn } = require("child_process");
    const xvfb = spawn("Xvfb", [":55", "-screen", "0", "1280x900x24", "-ac"], {
      stdio: "ignore", detached: true,
    });
    xvfb.unref();
    execSync("sleep 1");
    process.env.DISPLAY = ":55";
  }

  console.log(`Logging in as: ${EMAIL}`);
  console.log("Opening browser...");

  const context = await chromium.launchPersistentContext(USER_DATA_DIR, {
    headless: false,
    viewport: { width: 1280, height: 900 },
    args: ["--disable-blink-features=AutomationControlled", "--no-sandbox"],
  });

  const page = context.pages()[0] || await context.newPage();

  // Load doordash.com first for base cookies
  console.log("Loading DoorDash...");
  await page.goto("https://www.doordash.com/", {
    waitUntil: "domcontentloaded",
    timeout: 20000,
  });
  await page.waitForTimeout(3000);

  // Navigate to identity page
  console.log("Navigating to login page...");
  await page.goto(`https://identity.doordash.com/auth?client_id=${CLIENT_ID}&intl=en-US&is_iframe_modal=true&layout=identity_web_iframe&prompt=none&redirect_uri=https%3A%2F%2Fwww.doordash.com%2Fpost-login%2F&response_type=code&scope=%2A&state=%2F%7C%7Clogin`, {
    waitUntil: "domcontentloaded",
    timeout: 20000,
  });
  await page.waitForTimeout(3000);

  // Get XSRF-TOKEN
  const cookies = await context.cookies("https://identity.doordash.com");
  const xsrfCookie = cookies.find(c => c.name === "XSRF-TOKEN");
  const csrf = xsrfCookie?.value || "";

  if (!csrf) {
    console.log("No CSRF token found. The page may have been blocked.");
    console.log(`Page: ${page.url()}`);
    await context.close();
    return;
  }

  // Submit email
  console.log("Submitting email...");
  const emailResult = await page.evaluate(async ({ email, clientId, csrf }) => {
    try {
      const res = await fetch("/v2/auth/guided/email", {
        method: "POST",
        headers: { "content-type": "application/json", "x-xsrf-token": csrf },
        credentials: "include",
        body: JSON.stringify({
          client_id: clientId, clientId, layout: "identity_web_iframe",
          deviceId: null, redirectUri: "https://www.doordash.com/post-login/",
          responseType: "code", scope: "*", state: "/||login", username: email,
        }),
      });
      const text = await res.text();
      try { return { ok: res.ok, body: JSON.parse(text) }; }
      catch { return { ok: false, error: text.slice(0, 300) }; }
    } catch (e) { return { ok: false, error: e.message }; }
  }, { email: EMAIL, clientId: CLIENT_ID, csrf });

  if (!emailResult.ok) {
    console.log("Email submit failed:", JSON.stringify(emailResult, null, 2));
    await context.close();
    return;
  }

  console.log("Email accepted!");
  const channels = emailResult.body?.mfaChannels?.map(c => `${c.notificationType}: ${c.contact}`) || [];
  console.log("Available channels:", channels.join(", "));

  // Send OTP
  const channel = await ask("Send OTP via (email/sms): ") || "email";

  await page.evaluate(async ({ channel, csrf }) => {
    await fetch("https://risk-bff.doordash.com/challenges", {
      method: "POST",
      headers: { "content-type": "application/json", "x-xsrf-token": csrf },
      credentials: "include",
      body: JSON.stringify({
        operationName: "generatePasscodeBFFRisk",
        variables: {
          channel, action: "login", experience: "doordash", language: "en-US",
          mfaDetail: { deviceId: null, sessionId: null },
        },
        query: `mutation generatePasscodeBFFRisk($action: String!, $channel: String!, $experience: String, $language: String, $mfaDetail: MfaDetail, $shouldForceNewCode: Boolean) {
          generatePasscode(action: $action, channel: $channel, experience: $experience, language: $language, mfaDetail: $mfaDetail, shouldForceNewCode: $shouldForceNewCode) {
            action channel contactAddress tokenExpiresAt __typename
          }
        }`,
      }),
    });
  }, { channel, csrf });

  console.log("OTP sent!");
  const otp = await ask("Enter OTP: ");

  // Submit OTP
  const loginResult = await page.evaluate(async ({ email, otp, clientId, csrf }) => {
    try {
      const res = await fetch("/v2/auth/guided/login/email", {
        method: "POST",
        headers: { "content-type": "application/json", "x-xsrf-token": csrf },
        credentials: "include",
        body: JSON.stringify({
          clientId, layout: "identity_web_iframe", deviceId: null,
          redirectUri: "https://www.doordash.com/post-login/",
          responseType: "code", scope: "*", state: "/||login",
          password: otp, username: email,
        }),
      });
      const text = await res.text();
      try { return { ok: res.ok, body: JSON.parse(text) }; }
      catch { return { ok: false, error: text.slice(0, 300) }; }
    } catch (e) { return { ok: false, error: e.message }; }
  }, { email: EMAIL, otp, clientId: CLIENT_ID, csrf });

  if (loginResult.ok && loginResult.body?.loginResponse?.redirectUri) {
    console.log("Login successful! Setting session...");
    await page.goto(loginResult.body.loginResponse.redirectUri, {
      waitUntil: "domcontentloaded", timeout: 15000,
    });
    await page.waitForTimeout(3000);
    console.log("Done! Session saved. You can now run the MCP server.");
  } else {
    console.log("Login failed:", JSON.stringify(loginResult, null, 2));
  }

  await context.close();
}

main().catch(console.error);
