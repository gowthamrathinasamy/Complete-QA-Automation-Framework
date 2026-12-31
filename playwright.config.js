const { defineConfig, devices } = require("@playwright/test");
const dotenv = require("dotenv");
const { getAppUrl } = require("./config/env");

// Capture the opt-in before dotenv runs. A value in .env must not enable live probes.
const liveSecurityRequested = process.env.SECURITY_LIVE_OPT_IN === "true";
// The same applies to paid AI calls: a key in .env alone must never start them.
const liveAiRequested = process.env.AI_LIVE_OPT_IN === "true";
dotenv.config();
process.env.AI_LIVE_OPT_IN = String(liveAiRequested);

if (liveSecurityRequested) {
  process.env.SECURITY_LIVE_OPT_IN = "true";
  process.env.SECURITY_TESTS = "true";
} else {
  delete process.env.SECURITY_LIVE_OPT_IN;
  delete process.env.SECURITY_TESTS;
}

const LIVE_SECURITY_SPEC = "**/security.spec.js";
// These specs need no browser, so each group runs once in its own project.
const NON_BROWSER_SPECS = ["**/tests/ai/**", "**/tests/api/**", "**/tests/db/**"];
const desktopIgnore = liveSecurityRequested
  ? NON_BROWSER_SPECS
  : [...NON_BROWSER_SPECS, LIVE_SECURITY_SPEC];

// The UI specs use a public site over the internet, so a dropped download can fail a correct test.
// One local retry covers that and is reported as flaky. The other projects get none.
const browserRetries = process.env.CI ? 2 : 1;

module.exports = defineConfig({
  testDir: "./tests",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: [
    [process.env.CI ? "github" : "list"],
    ["html", { open: "never" }],
    ["junit", { outputFile: "test-results/junit.xml" }],
    ["./utils/security/securityReporter.js"],
    ["./utils/ai/aiReporter.js"],
  ],
  expect: { timeout: 10000 },
  use: {
    baseURL: getAppUrl(),
    actionTimeout: 15000,
    navigationTimeout: 30000,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    video: "retain-on-failure",
  },
  projects: [
    {
      name: "ai",
      testMatch: ["**/tests/ai/**/*.spec.js"],
    },
    {
      name: "api",
      testMatch: ["**/tests/api/**/*.spec.js"],
    },
    {
      name: "db",
      testMatch: ["**/tests/db/**/*.spec.js"],
    },
    {
      name: "chromium",
      retries: browserRetries,
      testIgnore: desktopIgnore,
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "firefox",
      retries: browserRetries,
      // Live probes stay on Chromium and WebKit so another browser does not add scan traffic.
      testIgnore: [...NON_BROWSER_SPECS, LIVE_SECURITY_SPEC],
      use: { ...devices["Desktop Firefox"] },
    },
    {
      name: "webkit",
      retries: browserRetries,
      testIgnore: desktopIgnore,
      use: { ...devices["Desktop Safari"] },
    },
    {
      name: "mobile-chrome",
      retries: browserRetries,
      testMatch: ["**/tests/ui/**/*.spec.js"],
      use: { ...devices["Pixel 7"] },
    },
  ],
});
