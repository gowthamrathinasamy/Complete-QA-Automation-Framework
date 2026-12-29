const assert = require("node:assert/strict");
const test = require("node:test");
const {
  analyzeResponse,
  loadSecurityConfig,
  redactSecrets,
  sanitizeUrl,
  validateTargets,
} = require("../../utils/security/securityChecks");

test("does not classify ordinary client validation responses as vulnerabilities", () => {
  const result = analyzeResponse({
    category: "validation",
    payload: "'",
    body: "Please enter a valid value.",
    status: 400,
  });
  assert.equal(result.result, "PASS");
});

test("flags specific SQL diagnostics, but treats an isolated server error as review", () => {
  const databaseError = analyzeResponse({
    category: "sql",
    payload: "'",
    body: "SQL syntax error near user input",
    status: 500,
  });
  const genericError = analyzeResponse({
    category: "validation",
    payload: "x",
    body: "Internal Server Error",
    status: 500,
    baselineStatus: 200,
  });
  const failedBaseline = analyzeResponse({
    category: "validation",
    payload: "x",
    body: "Internal Server Error",
    status: 500,
    baselineStatus: 500,
  });
  assert.equal(databaseError.result, "FAIL");
  assert.equal(genericError.result, "NEEDS REVIEW");
  assert.equal(failedBaseline.result, "NEEDS REVIEW");
});

test("detects executed XSS canaries and redacts secrets in evidence", () => {
  const result = analyzeResponse({
    category: "xss",
    payload: "<svg>",
    status: 200,
    javascriptExecuted: true,
  });
  assert.equal(result.result, "FAIL");
  assert.equal(
    analyzeResponse({
      category: "xss",
      payload: "<img>",
      status: 200,
      unescapedMarkup: true,
    }).result,
    "FAIL",
  );
  assert.doesNotMatch(redactSecrets("Bearer abc.def token=secret123"), /abc\.def|secret123/);
});

test("detects exposed bearer credentials without including them in evidence", () => {
  const result = analyzeResponse({
    category: "validation",
    payload: "x",
    body: "Authorization: Bearer very-long-example-token-value",
    status: 200,
  });
  assert.equal(result.result, "FAIL");
  assert.doesNotMatch(JSON.stringify(result), /very-long-example-token-value/);
  assert.doesNotMatch(redactSecrets('password: "my secret password"'), /my secret password/);
});

test("sanitizes sensitive URL query parameters", () => {
  const url = sanitizeUrl("https://example.test/search?query=hello&access_token=hidden");
  assert.match(url, /query=%5BREDACTED%5D/);
  assert.doesNotMatch(url, /hidden/);
});

test("requires exact allowlisted origins and non-destructive approval for POST", () => {
  const allowedOrigins = new Set(["https://test.example"]);
  assert.throws(
    () =>
      validateTargets(
        [{ name: "outside", url: "https://other.example/", queryParams: ["q"] }],
        allowedOrigins,
      ),
    /not in SECURITY_ALLOWED_ORIGINS/,
  );
  assert.throws(
    () =>
      validateTargets(
        [
          {
            name: "write",
            url: "https://test.example/",
            api: [{ name: "write API", url: "https://test.example/api", method: "POST", body: { q: "" } }],
          },
        ],
        allowedOrigins,
      ),
    /nonDestructive: true/,
  );
});

test("restricts dropdown checks to explicitly configured option labels", () => {
  assert.throws(
    () =>
      validateTargets(
        [
          {
            name: "filters",
            url: "https://test.example/",
            inputs: [
              {
                name: "category",
                selector: "select[name=category]",
                control: "select",
                options: ["Books"],
                checks: ["xss"],
              },
            ],
          },
        ],
        new Set(["https://test.example"]),
      ),
    /may use only validation checks/,
  );
});

test("validates the documented example manifest shape", () => {
  const { targets } = require("../../config/securityTargets.example.json");
  assert.doesNotThrow(() => validateTargets(targets, new Set(["https://test.example.invalid"])));
});

test("rejects configured targets that do not run any checks", () => {
  assert.throws(
    () =>
      validateTargets(
        [{ name: "empty", url: "https://test.example/" }],
        new Set(["https://test.example"]),
      ),
    /does not define any checks/,
  );
});

test("requires opt-in, explicit allowlisting, and a configured target manifest", () => {
  assert.equal(loadSecurityConfig({ enabled: false }), null);
  assert.throws(
    () => loadSecurityConfig({ enabled: true, allowedOriginsValue: "", targetsFile: "missing.json" }),
    /SECURITY_ALLOWED_ORIGINS is empty/,
  );
});
