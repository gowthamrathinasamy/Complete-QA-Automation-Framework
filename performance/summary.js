const ms = (value) => (value === undefined ? "n/a" : `${value.toFixed(1)} ms`);
const percent = (value) => (value === undefined ? "n/a" : `${(value * 100).toFixed(2)}%`);

export function listThresholds(data) {
  return Object.entries(data.metrics).flatMap(([metric, { thresholds = {} }]) =>
    Object.entries(thresholds).map(([limit, { ok }]) => ({ metric, limit, ok })),
  );
}

// One line for places where a table does not fit, such as a notice on the GitHub run page.
export function toSentence(data) {
  const values = (metric) => data.metrics[metric]?.values || {};
  const duration = values("http_req_duration");
  const thresholds = listThresholds(data);
  return [
    `${thresholds.filter(({ ok }) => ok).length} of ${thresholds.length} limits met`,
    `${values("http_reqs").count ?? 0} requests at ${(values("http_reqs").rate ?? 0).toFixed(1)}/s`,
    `${percent(values("http_req_failed").rate)} failed`,
    `median ${ms(duration.med)}`,
    `p95 ${ms(duration["p(95)"])}`,
    `p99 ${ms(duration["p(99)"])}`,
  ].join(", ");
}

export function toMarkdown(data, profile) {
  const values = (metric) => data.metrics[metric]?.values || {};
  const requests = values("http_reqs");
  const duration = values("http_req_duration");
  const thresholds = listThresholds(data);
  const failed = thresholds.filter(({ ok }) => !ok).length;
  return [
    `# Performance: ${profile}`,
    "",
    `Result: ${failed ? `${failed} of ${thresholds.length} limits exceeded` : `all ${thresholds.length} limits met`}. Target: the practice API on the same machine, so these figures are not those of a deployed system.`,
    "",
    "| Measure | Value |",
    "| --- | --- |",
    `| Requests | ${requests.count ?? 0} |`,
    `| Throughput | ${(requests.rate ?? 0).toFixed(1)} requests/s |`,
    `| Failed requests | ${percent(values("http_req_failed").rate)} |`,
    `| Checks passed | ${percent(values("checks").rate)} |`,
    `| Response time, median | ${ms(duration.med)} |`,
    `| Response time, 95th percentile | ${ms(duration["p(95)"])} |`,
    `| Response time, 99th percentile | ${ms(duration["p(99)"])} |`,
    `| Response time, slowest | ${ms(duration.max)} |`,
    `| Journeys not started in time | ${values("dropped_iterations").count ?? 0} |`,
    "",
    "| Limit | Metric | Result |",
    "| --- | --- | --- |",
    ...thresholds.map(({ metric, limit, ok }) => `| ${limit} | ${metric} | ${ok ? "met" : "**exceeded**"} |`),
    "",
  ].join("\n");
}
