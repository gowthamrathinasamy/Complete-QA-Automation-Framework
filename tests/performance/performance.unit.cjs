const assert = require("node:assert/strict");
const test = require("node:test");

test("only loopback addresses are accepted", async () => {
  const { requireLoopback } = await import("../../performance/profiles.js");
  for (const url of ["http://127.0.0.1:4000", "http://localhost:4000", "http://[::1]:4000"]) {
    assert.equal(requireLoopback(url), url);
  }
  for (const url of [
    undefined,
    "",
    "https://www.practiceqaautomation.com",
    "http://127.0.0.1.example.com:80",
    "http://127.0.0.1:4000@example.com",
    "http://localhost:4000/../",
  ]) {
    assert.throws(() => requireLoopback(url), /only against a loopback address/, String(url));
  }
});

test("every profile runs both journeys and has limits", async () => {
  const { PROFILES, getOptions } = await import("../../performance/profiles.js");
  for (const name of Object.keys(PROFILES)) {
    const { scenarios, thresholds } = getOptions(name);
    assert.deepEqual(Object.values(scenarios).map(({ exec }) => exec), ["browse", "buy"]);
    assert.ok(thresholds.http_req_failed && thresholds.checks, name);
    assert.ok(Object.keys(thresholds).some((metric) => metric.startsWith("http_req_duration")), name);
  }
  assert.throws(() => getOptions("huge"), /Unknown performance profile/);
});

test("the report shows the measurements and any exceeded limit", async () => {
  const { toMarkdown, toSentence } = await import("../../performance/summary.js");
  const data = {
    metrics: {
      http_reqs: { values: { count: 1000, rate: 99.96 } },
      http_req_failed: { values: { rate: 0.005 }, thresholds: { "rate<0.01": { ok: true } } },
      http_req_duration: { values: { med: 3, "p(95)": 250.04, "p(99)": 300, max: 410 }, thresholds: { "p(95)<200": { ok: false } } },
    },
  };
  const report = toMarkdown(data, "load");
  assert.match(report, /1 of 2 limits exceeded/);
  assert.match(report, /Throughput \| 100\.0 requests\/s/);
  assert.match(report, /Failed requests \| 0\.50%/);
  assert.match(report, /95th percentile \| 250\.0 ms/);
  assert.match(report, /p\(95\)<200 \| http_req_duration \| \*\*exceeded\*\*/);
  assert.match(report, /Journeys not started in time \| 0 /);
  assert.equal(
    toSentence(data),
    "1 of 2 limits met, 1000 requests at 100.0/s, 0.50% failed, median 3.0 ms, p95 250.0 ms, p99 300.0 ms",
  );
});
