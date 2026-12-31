require("dotenv").config();

const { spawnSync } = require("node:child_process");
const { loadSecurityConfig } = require("../utils/security/securityChecks");

loadSecurityConfig({ enabled: true });

const result = spawnSync(
  process.execPath,
  [require.resolve("@playwright/test/cli"), "test", "tests/security/security.spec.js"],
  {
    stdio: "inherit",
    env: {
      ...process.env,
      SECURITY_TESTS: "true",
      SECURITY_LIVE_OPT_IN: "true",
    },
  },
);

if (result.error) {
  throw result.error;
}
process.exit(result.status ?? 1);
