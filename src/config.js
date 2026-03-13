const path = require("path");
const fs = require("fs");

// Load .env file if it exists
const envPath = path.join(__dirname, "..", ".env");
if (fs.existsSync(envPath)) {
  const lines = fs.readFileSync(envPath, "utf-8").split("\n");
  for (const line of lines) {
    const match = line.match(/^([^#=]+)=(.*)$/);
    if (match) {
      const key = match[1].trim();
      const value = match[2].trim();
      if (!process.env[key]) process.env[key] = value;
    }
  }
}

const EMAIL = process.env.DOORDASH_EMAIL;
const CLIENT_ID = "1666519390426295040";
const REDIRECT_URI = "https://www.doordash.com/post-login/";

if (!EMAIL) {
  console.error("Error: DOORDASH_EMAIL not set. Create a .env file or set the environment variable.");
  console.error("  cp .env.example .env && edit .env");
  process.exit(1);
}

module.exports = { EMAIL, CLIENT_ID, REDIRECT_URI };
