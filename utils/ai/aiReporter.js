const fs = require("node:fs");
const path = require("node:path");

const round = (value) => Number(value.toFixed(3));

// Collects the ai-metric.json attachments of a run into one table per metric and model.
class AiReporter {
  constructor({ outputDir = "test-results" } = {}) {
    this.outputDir = outputDir;
    this.metricsByTest = new Map();
  }

  onTestEnd(test, result) {
    const metrics = result.attachments
      .filter((attachment) => attachment.name === "ai-metric.json" && attachment.body)
      .map((attachment) => JSON.parse(attachment.body.toString("utf8")));
    this.metricsByTest.set(test.id, metrics);
  }

  onEnd() {
    const metrics = [...this.metricsByTest.values()].flat();
    if (metrics.length === 0) {
      return;
    }
    const groups = Object.values(Object.groupBy(metrics, ({ metric, model }) => `${metric} | ${model}`))
      .map((group) => {
        const scores = group.map((item) => item.score);
        return {
          metric: group[0].metric,
          model: group[0].model,
          limit: group[0].limit,
          cases: group.length,
          mean: round(scores.reduce((sum, score) => sum + score, 0) / scores.length),
          lowest: round(Math.min(...scores)),
          highest: round(Math.max(...scores)),
          failed: group.filter((item) => !item.passed).length,
        };
      })
      .sort((left, right) => left.metric.localeCompare(right.metric));

    const lines = [
      "# AI evaluation",
      "",
      "Scores for the model named \"mock\" show that the chatbot pipeline and the evaluators work. They do not describe the quality of a real language model.",
      "",
      "| Metric | Model | Cases | Mean | Lowest | Highest | Limit | Failed |",
      "| --- | --- | --- | --- | --- | --- | --- | --- |",
      ...groups.map((group) =>
        `| ${[group.metric, group.model, group.cases, group.mean, group.lowest, group.highest, group.limit, group.failed].join(" | ")} |`,
      ),
      "",
    ];
    fs.mkdirSync(this.outputDir, { recursive: true });
    fs.writeFileSync(path.join(this.outputDir, "ai-evaluation.json"), JSON.stringify(metrics, null, 2));
    fs.writeFileSync(path.join(this.outputDir, "ai-evaluation.md"), lines.join("\n"));
    console.log(`\nAI evaluation: ${metrics.length} measurements. See ${path.join(this.outputDir, "ai-evaluation.md")}`);
  }
}

module.exports = AiReporter;
