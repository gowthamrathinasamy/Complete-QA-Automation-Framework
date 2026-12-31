const fs = require("node:fs");
const path = require("node:path");

const RESULTS = ["FAIL", "NEEDS REVIEW", "PASS"];

function cell(value) {
  return String(value ?? "").replace(/[<>|`\r\n]/g, " ").trim();
}

function toMarkdown(findings) {
  const categories = [...new Set(findings.map((finding) => finding.category))].sort();
  const count = (category, result) =>
    findings.filter((finding) => finding.category === category && finding.result === result).length;
  const attention = RESULTS.slice(0, 2).flatMap((result) =>
    findings.filter((finding) => finding.result === result),
  );
  return [
    "# Security findings",
    "",
    "A FAIL finding in a test that passed is a seeded example the test expects to be detected.",
    "",
    `| Category | ${RESULTS.join(" | ")} |`,
    "| --- | --- | --- | --- |",
    ...categories.map((category) => `| ${category} | ${RESULTS.map((result) => count(category, result)).join(" | ")} |`),
    "",
    "## Findings that failed or need review",
    "",
    ...(attention.length
      ? [
          "| Result | Severity | Category | Target | Parameter | Evidence | Browser | Test |",
          "| --- | --- | --- | --- | --- | --- | --- | --- |",
          ...attention.map((finding) =>
            `| ${[
              finding.result,
              finding.severity,
              finding.category,
              finding.target,
              finding.parameter,
              finding.evidence.map((item) => item.type).join(", "),
              finding.project,
              finding.testStatus,
            ].map(cell).join(" | ")} |`,
          ),
        ]
      : ["None."]),
    "",
  ].join("\n");
}

// Collects the security-finding.json attachments of a run into one summary. Writes nothing when
// a run has no security findings.
class SecurityReporter {
  constructor({ outputDir = "test-results" } = {}) {
    this.outputDir = outputDir;
    this.findingsByTest = new Map();
  }

  onTestEnd(test, result) {
    const findings = result.attachments
      .filter((attachment) => attachment.name === "security-finding.json" && attachment.body)
      .map((attachment) => ({
        ...JSON.parse(attachment.body.toString("utf8")),
        test: test.title,
        testStatus: result.status,
        project: test.parent.project()?.name,
      }));
    // A retry replaces the findings of the earlier attempt.
    this.findingsByTest.set(test.id, findings);
  }

  onEnd() {
    const findings = [...this.findingsByTest.values()].flat();
    if (findings.length === 0) {
      return;
    }
    fs.mkdirSync(this.outputDir, { recursive: true });
    fs.writeFileSync(path.join(this.outputDir, "security-summary.json"), JSON.stringify(findings, null, 2));
    fs.writeFileSync(path.join(this.outputDir, "security-summary.md"), toMarkdown(findings));
    const totals = RESULTS.map((result) => `${findings.filter((finding) => finding.result === result).length} ${result}`);
    console.log(`\nSecurity findings: ${totals.join(", ")}. See ${path.join(this.outputDir, "security-summary.md")}`);
  }
}

module.exports = SecurityReporter;
