// Load shapes and pass limits. "iterations per second" below means complete user journeys:
// browsing makes 3 requests and buying makes 2.
const strict = {
  http_req_failed: ["rate<0.01"],
  checks: ["rate>0.99"],
  "http_req_duration{scenario:browse}": ["p(95)<200", "p(99)<500"],
  "http_req_duration{scenario:buy}": ["p(95)<200", "p(99)<500"],
};

function steady(exec, rate) {
  return { executor: "constant-arrival-rate", exec, rate, timeUnit: "1s", duration: "1m", preAllocatedVUs: 20, maxVUs: 100 };
}

function rising(exec, targets) {
  return {
    executor: "ramping-arrival-rate",
    exec,
    startRate: targets[0],
    timeUnit: "1s",
    preAllocatedVUs: 50,
    maxVUs: 300,
    stages: targets.map((target) => ({ target, duration: "30s" })),
  };
}

export const PROFILES = {
  // One user per journey: is the script working and is the API healthy?
  smoke: {
    scenarios: {
      browse: { executor: "constant-vus", exec: "browse", vus: 1, duration: "10s" },
      buy: { executor: "constant-vus", exec: "buy", vus: 1, duration: "10s" },
    },
    thresholds: strict,
  },
  // Steady expected traffic, about 170 requests per second.
  load: {
    scenarios: { browse: steady("browse", 50), buy: steady("buy", 10) },
    thresholds: strict,
  },
  // Rising traffic, up to about 1,900 requests per second, to see how the API degrades.
  stress: {
    scenarios: { browse: rising("browse", [50, 150, 300, 600]), buy: rising("buy", [10, 20, 40, 50]) },
    thresholds: {
      http_req_failed: ["rate<0.05"],
      checks: ["rate>0.95"],
      http_req_duration: ["p(95)<1000"],
    },
  },
};

export function getOptions(name) {
  const profile = PROFILES[name];
  if (!profile) {
    throw new Error(`Unknown performance profile "${name}". Use ${Object.keys(PROFILES).join(", ")}.`);
  }
  return { ...profile, summaryTrendStats: ["avg", "med", "p(95)", "p(99)", "max"] };
}

// Load tests may only ever reach this computer.
export function requireLoopback(url) {
  if (!/^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):\d{1,5}$/.test(url || "")) {
    throw new Error(`Performance tests run only against a loopback address such as http://127.0.0.1:4000, not "${url}".`);
  }
  return url;
}
