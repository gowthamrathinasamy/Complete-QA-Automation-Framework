const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");
const { setTimeout: delay } = require("node:timers/promises");

const ROOT = path.resolve(__dirname, "..");
const K6 = process.env.K6_BIN || "k6";
// slow-check delays every response and succeeds only if the response-time limits notice.
const RUNS = {
  smoke: { profile: "smoke" },
  load: { profile: "load" },
  stress: { profile: "stress" },
  "slow-check": { profile: "smoke", delayMs: 400 },
};

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer().once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

async function waitUntilReady(url, server) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (server.exitCode !== null) {
      break;
    }
    const healthy = await fetch(`${url}/api/health`).then((response) => response.ok, () => false);
    if (healthy) {
      return;
    }
    await delay(200);
  }
  throw new Error("The practice API did not start.");
}

async function main() {
  const name = process.argv[2] || "smoke";
  const run = RUNS[name];
  if (!run) {
    throw new Error(`Unknown performance run "${name}". Use ${Object.keys(RUNS).join(", ")}.`);
  }
  if (spawnSync(K6, ["version"], { stdio: "inherit" }).error) {
    throw new Error("k6 is not installed. See https://grafana.com/docs/k6/latest/set-up/install-k6/ or run the Performance workflow on GitHub.");
  }

  fs.mkdirSync(path.join(ROOT, "performance-results"), { recursive: true });
  const results = `performance-results/${name}`;
  fs.rmSync(path.join(ROOT, `${results}.json`), { force: true });

  const port = await freePort();
  const url = `http://127.0.0.1:${port}`;
  const server = spawn(process.execPath, ["services/practice-api/practiceqa-api.mjs", `--port=${port}`, "--quiet"], {
    cwd: ROOT,
    stdio: ["ignore", "ignore", "inherit"],
  });
  let exitCode;
  try {
    await waitUntilReady(url, server);
    const settings = { BASE_URL: url, PROFILE: run.profile, RESULTS_FILE: results, DELAY_MS: run.delayMs };
    const flags = Object.entries(settings)
      .filter(([, value]) => value !== undefined)
      .flatMap(([key, value]) => ["-e", `${key}=${value}`]);
    exitCode = await new Promise((resolve, reject) => {
      spawn(K6, ["run", ...flags, "performance/shop.js"], {
        cwd: ROOT,
        stdio: "inherit",
        env: { ...process.env, K6_NO_USAGE_REPORT: "true" },
      })
        .once("error", reject)
        .once("close", resolve);
    });
  } finally {
    server.kill();
  }

  const { listThresholds, toSentence } = await import("../performance/summary.js");
  if (name === "slow-check") {
    const summary = JSON.parse(fs.readFileSync(path.join(ROOT, `${results}.json`), "utf8"));
    const exceeded = listThresholds(summary).filter(({ ok }) => !ok).map(({ metric }) => metric);
    const onlyResponseTimes = exceeded.length > 0 && exceeded.every((metric) => metric.startsWith("http_req_duration"));
    if (exitCode === 0 || !onlyResponseTimes) {
      throw new Error(`The slow API should have exceeded only the response-time limits. Exceeded: ${exceeded.join(", ") || "none"}.`);
    }
    console.log("The slowed API exceeded the response-time limits, as intended.");
    return;
  }
  if (process.env.GITHUB_STEP_SUMMARY && fs.existsSync(path.join(ROOT, `${results}.md`))) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, fs.readFileSync(path.join(ROOT, `${results}.md`)));
  }
  if (process.env.GITHUB_ACTIONS && fs.existsSync(path.join(ROOT, `${results}.json`))) {
    const summary = JSON.parse(fs.readFileSync(path.join(ROOT, `${results}.json`), "utf8"));
    console.log(`::notice title=Performance ${name}::${toSentence(summary)}`);
  }
  process.exitCode = exitCode ?? 1;
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
