require("dotenv").config();

const { spawnSync } = require("node:child_process");

const missing = ["AI_BASE_URL", "AI_MODEL"].filter((name) => !process.env[name]);
if (missing.length > 0) {
  console.error(`Live AI tests need ${missing.join(" and ")}. See .env.example.`);
  process.exit(1);
}

const { host } = new URL(process.env.AI_BASE_URL);
console.log(`Sending test prompts to ${process.env.AI_MODEL} at ${host}. The provider may charge for them.`);

const result = spawnSync(
  process.execPath,
  [require.resolve("@playwright/test/cli"), "test", "--project=ai", ...process.argv.slice(2)],
  { stdio: "inherit", env: { ...process.env, AI_LIVE_OPT_IN: "true" } },
);
if (result.error) {
  throw result.error;
}
process.exit(result.status ?? 1);
