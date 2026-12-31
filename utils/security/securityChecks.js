const fs = require("node:fs");
const path = require("node:path");

const supportedMethods = new Set(["GET", "HEAD", "OPTIONS", "POST"]);

// These describe an effect of the probe, so text that was already there is only worth a review.
const probeEffects = new Set(["database-error", "stack-trace", "internal-path"]);

function accessControlChecks(target) {
  return [target.accessControl || []].flat();
}

function redactSecrets(value) {
  return String(value)
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [REDACTED]")
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, "[REDACTED JWT]")
    .replace(/(https?:\/\/)[^/@\s:]+:[^/@\s]+@/gi, "$1[REDACTED]@")
    .replace(
      /((?:api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|password|authorization|token|secret)\s*["']?\s*[:=]\s*)("[^"]*"|'[^']*')/gi,
      "$1[REDACTED]",
    )
    .replace(
      /((?:api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|password|authorization|token|secret)\s*["']?\s*[:=]\s*["']?)[^"'\s,;}<]{4,}/gi,
      "$1[REDACTED]",
    );
}

function sanitizeUrl(value) {
  const url = new URL(value);
  url.username = "";
  url.password = "";
  for (const key of url.searchParams.keys()) {
    url.searchParams.set(key, "[REDACTED]");
  }
  return url.toString();
}

function validateTargetUrl(value, allowedOrigins, targetName) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`Security target "${targetName}" has an invalid URL.`);
  }

  if (url.username || url.password) {
    throw new Error(`Security target "${targetName}" must not include URL credentials.`);
  }
  if (!allowedOrigins.has(url.origin)) {
    throw new Error(
      `Security target "${targetName}" uses origin "${url.origin}", which is not in SECURITY_ALLOWED_ORIGINS. Replace the example URL in config/securityTargets.json with an authorized test URL, or add its exact origin to SECURITY_ALLOWED_ORIGINS.`,
    );
  }
  return url;
}

function validateTargets(targets, allowedOrigins) {
  if (!Array.isArray(targets) || targets.length === 0) {
    throw new Error("The security target manifest must contain at least one target.");
  }

  for (const target of targets) {
    if (!target || typeof target.name !== "string" || !target.name.trim()) {
      throw new Error("Every security target must have a non-empty name.");
    }
    validateTargetUrl(target.url, allowedOrigins, target.name);
    for (const [property, value] of [
      ["queryParams", target.queryParams],
      ["inputs", target.inputs],
      ["api", target.api],
    ]) {
      if (value !== undefined && !Array.isArray(value)) {
        throw new Error(`Target "${target.name}" property "${property}" must be an array.`);
      }
    }

    for (const parameter of target.queryParams || []) {
      if (typeof parameter !== "string" || !parameter.trim()) {
        throw new Error(`Target "${target.name}" has an invalid query parameter name.`);
      }
    }

    for (const input of target.inputs || []) {
      if (!input.name || !input.selector) {
        throw new Error(`Every input on target "${target.name}" needs a name and selector.`);
      }
      const control = input.control || "text";
      if (!["text", "select"].includes(control)) {
        throw new Error(`Input "${input.name}" on target "${target.name}" has an unsupported control type.`);
      }
      const checks = input.checks || (control === "select" ? ["validation"] : ["sql", "xss", "validation"]);
      if (
        !Array.isArray(checks) ||
        !checks.length ||
        checks.some((check) => !["sql", "xss", "validation"].includes(check))
      ) {
        throw new Error(`Input "${input.name}" on target "${target.name}" has an unsupported check.`);
      }
      if (
        control === "select" &&
        (!Array.isArray(input.options) ||
          input.options.length === 0 ||
          input.options.some((option) => typeof option !== "string") ||
          checks.some((check) => check !== "validation"))
      ) {
        throw new Error(
          `Select input "${input.name}" needs configured option labels and may use only validation checks.`,
        );
      }
      if (input.submitSelector && input.safeToSubmit !== true) {
        throw new Error(
          `Input "${input.name}" on target "${target.name}" may submit only when safeToSubmit is true.`,
        );
      }
    }

    for (const endpoint of target.api || []) {
      if (!endpoint.name || !endpoint.url) {
        throw new Error(`Every API endpoint on target "${target.name}" needs a name and URL.`);
      }
      if (
        (endpoint.queryParams !== undefined && !Array.isArray(endpoint.queryParams)) ||
        (endpoint.bodyParams !== undefined && !Array.isArray(endpoint.bodyParams))
      ) {
        throw new Error(`API endpoint "${endpoint.name}" parameter lists must be arrays.`);
      }
      validateTargetUrl(endpoint.url, allowedOrigins, `${target.name}/${endpoint.name}`);
      const method = (endpoint.method || "GET").toUpperCase();
      if (!supportedMethods.has(method)) {
        throw new Error(`API endpoint "${endpoint.name}" uses unsupported method "${method}".`);
      }
      if (
        method === "POST" &&
        (endpoint.nonDestructive !== true ||
          !endpoint.body ||
          typeof endpoint.body !== "object" ||
          Array.isArray(endpoint.body))
      ) {
        throw new Error(
          `POST endpoint "${endpoint.name}" needs a body and explicit nonDestructive: true approval.`,
        );
      }
      for (const parameter of endpoint.queryParams || []) {
        if (typeof parameter !== "string" || !parameter.trim()) {
          throw new Error(`API endpoint "${endpoint.name}" has an invalid query parameter name.`);
        }
      }
      for (const parameter of endpoint.bodyParams || []) {
        if (method !== "POST") {
          throw new Error(
            `API endpoint "${endpoint.name}" body parameters require an explicitly approved POST endpoint.`,
          );
        }
        if (
          typeof parameter !== "string" ||
          !Object.prototype.hasOwnProperty.call(endpoint.body || {}, parameter)
        ) {
          throw new Error(
            `Body parameter "${parameter}" on endpoint "${endpoint.name}" must exist in its body template.`,
          );
        }
      }
    }

    const hasApiParameters = (target.api || []).some(
      (endpoint) => endpoint.queryParams?.length || endpoint.bodyParams?.length,
    );
    if (
      !target.queryParams?.length &&
      !target.inputs?.length &&
      !hasApiParameters &&
      accessControlChecks(target).length === 0 &&
      !target.securityHeaders
    ) {
      throw new Error(`Security target "${target.name}" does not define any checks to run.`);
    }

    if (target.securityHeaders !== undefined && typeof target.securityHeaders !== "boolean") {
      throw new Error(`Target "${target.name}" property "securityHeaders" must be true or false.`);
    }

    const accessChecks = accessControlChecks(target);
    if (accessChecks.length > 1 && new Set(accessChecks.map((check) => check.role)).size !== accessChecks.length) {
      throw new Error(`Every access-control entry on target "${target.name}" needs a different role.`);
    }
    for (const accessControl of accessChecks) {
      const expected = accessControl.expectedDenied;
      if (
        !expected ||
        !(
          (Array.isArray(expected.statusCodes) && expected.statusCodes.length > 0) ||
          expected.urlPattern ||
          expected.selector
        )
      ) {
        throw new Error(
          `Access-control target "${target.name}" must define an expected denied status, URL pattern, or selector.`,
        );
      }
      if (expected.urlPattern) {
        try {
          new RegExp(expected.urlPattern);
        } catch {
          throw new Error(`Access-control target "${target.name}" has an invalid urlPattern.`);
        }
      }
      if (accessControl.storageState) {
        const statePath = path.resolve(accessControl.storageState);
        if (!fs.existsSync(statePath)) {
          throw new Error(`The configured access-control storage state does not exist.`);
        }
      }
    }
  }
}

function loadSecurityConfig({
  enabled = process.env.SECURITY_TESTS === "true",
  targetsFile = process.env.SECURITY_TARGETS_FILE || "config/securityTargets.json",
  allowedOriginsValue = process.env.SECURITY_ALLOWED_ORIGINS || "",
} = {}) {
  if (!enabled) {
    return null;
  }

  const configuredOrigins = allowedOriginsValue
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  if (configuredOrigins.length === 0) {
    throw new Error(
      "Security tests are enabled but SECURITY_ALLOWED_ORIGINS is empty. Set exact authorized origins before running.",
    );
  }

  const allowedOrigins = new Set();
  for (const origin of configuredOrigins) {
    let parsedOrigin;
    try {
      parsedOrigin = new URL(origin);
    } catch {
      throw new Error(`"${origin}" in SECURITY_ALLOWED_ORIGINS is not a valid origin.`);
    }
    if (!["http:", "https:"].includes(parsedOrigin.protocol)) {
      throw new Error(
        `"${origin}" in SECURITY_ALLOWED_ORIGINS has unsupported protocol "${parsedOrigin.protocol}". Use an HTTP(S) origin including its scheme, such as "https://qa.example.com" or "http://localhost:3000".`,
      );
    }
    if (parsedOrigin.username || parsedOrigin.password || parsedOrigin.search || parsedOrigin.hash) {
      throw new Error(`"${origin}" in SECURITY_ALLOWED_ORIGINS must not contain credentials, query parameters, or fragments. URL paths are ignored.`);
    }
    // Store only the origin so a configured URL such as https://example.com/shop
    // authorizes requests to that host without restricting or expanding the origin.
    allowedOrigins.add(parsedOrigin.origin);
  }

  const manifestPath = path.resolve(targetsFile);
  if (!fs.existsSync(manifestPath)) {
    throw new Error(
      `Security tests are enabled but target manifest "${manifestPath}" does not exist. Copy config/securityTargets.example.json to config/securityTargets.json and configure authorized test targets.`,
    );
  }

  let targets;
  try {
    ({ targets } = JSON.parse(fs.readFileSync(manifestPath, "utf8")));
  } catch (error) {
    throw new Error(`Unable to read the security target manifest: ${error.message}`);
  }
  validateTargets(targets, allowedOrigins);
  return { targets, allowedOrigins: [...allowedOrigins] };
}

function analyzeResponse({
  category,
  payload,
  body = "",
  baselineBody = "",
  status,
  baselineStatus,
  javascriptExecuted = false,
  unescapedMarkup = false,
}) {
  const indicators = [];
  const signatures = [
    {
      type: "database-error",
      pattern:
        /\b(?:SQL syntax|syntax error at or near|unterminated quoted string|ORA-\d{4,5}|SQLITE_ERROR|ER_PARSE_ERROR|ODBC SQL Server Driver|SQLite\/JDBCDriver|Unclosed quotation mark after the character string)\b|\bSQLSTATE\[[0-9A-Z]+\]|\bnear "[^"\n]{0,80}": syntax error/i,
      severity: "High",
    },
    {
      type: "stack-trace",
      pattern:
        /\b(?:Traceback \(most recent call last\)|(?:Exception|Error):[\s\S]{0,160}\n\s+at\s+[\w.$<>]+\s*\(|at\s+[\w.$<>]+\s+\([^)]*:\d+:\d+\)|\b(?:NullReferenceException|StackTrace)\b)/i,
      severity: "Medium",
    },
    {
      type: "internal-path",
      // /app and /home are also common URL paths, so those need a server-side file name.
      pattern:
        /(?<![\w.:/-])(?:\/(?:var\/www|srv|opt|etc)\/[\w./-]+|\/(?:app|home)\/[\w./-]+\.(?:(?:php|py|rb|java|jsp|cs|ts|go|sql|log|env|ini|conf|ya?ml|sh)\b|m?js:\d+))|[A-Z]:\\(?:inetpub|webapps|Users)\\[\w.\\-]+/i,
      severity: "Medium",
    },
    {
      type: "secret-disclosure",
      pattern:
        /\b(?:api[_-]?key|client[_-]?secret|access[_-]?token|private[_-]?key|token)\s*["']?\s*[:=]\s*["']?[A-Za-z0-9._~+/=-]{12,}|\bBearer\s+[A-Za-z0-9._~+/=-]{12,}|\bAKIA[0-9A-Z]{16}\b/i,
      severity: "High",
    },
  ];

  for (const signature of signatures) {
    const matches = [...body.matchAll(new RegExp(signature.pattern, "gi"))].map(([text]) => text);
    if (matches.length === 0) {
      continue;
    }
    const caused = probeEffects.has(signature.type)
      ? matches.find((text) => !baselineBody.includes(text))
      : matches[0];
    indicators.push({
      type: caused ? signature.type : `${signature.type}-before-probe`,
      severity: caused ? signature.severity : "Low",
      evidence: redactSecrets(caused || matches[0]).slice(0, 240),
      review: !caused,
    });
  }

  if (category === "xss" && javascriptExecuted) {
    indicators.push({
      type: "xss-executed",
      severity: "High",
      evidence: "The isolated page set the security XSS canary after receiving the probe.",
    });
  } else if (category === "xss" && unescapedMarkup) {
    indicators.push({
      type: "xss-unescaped-markup",
      severity: "High",
      evidence: "The input was rendered as active HTML markup.",
    });
  }

  let result = "PASS";
  let severity = "Informational";
  if (indicators.some((indicator) => !indicator.review)) {
    result = "FAIL";
    severity = indicators.some((indicator) => indicator.severity === "High") ? "High" : "Medium";
  } else if (indicators.length > 0 && !(status >= 500)) {
    result = "NEEDS REVIEW";
    severity = "Low";
  } else if (status >= 500) {
    result = "NEEDS REVIEW";
    severity = "Medium";
    indicators.push({
      type: "unexpected-server-error",
      severity,
      evidence:
        baselineStatus >= 500
          ? `The baseline and probe returned server errors (HTTP ${baselineStatus} and ${status}); no injection vulnerability is confirmed.`
          : `The probe returned HTTP ${status}; this alone is not classified as a vulnerability.`,
    });
  }

  const summary = redactSecrets(body).replace(/\s+/g, " ").trim();
  return {
    category,
    payload,
    expectedBehavior: "Input is handled safely; no database diagnostics, active markup, secrets, or implementation details are exposed.",
    actualBehavior: `HTTP ${Number.isInteger(status) ? status : "no response status"}`,
    evidence: indicators.length
      ? indicators.map(({ type, evidence }) => ({
          type,
          detail: evidence || summary.slice(0, 240),
        }))
      : [{ type: "response-inspected", detail: `Inspected ${body.length} response characters; no configured indicators detected.` }],
    severity,
    result,
  };
}

function createFinding({
  category,
  target,
  parameter,
  payload,
  status,
  baselineStatus,
  body,
  baselineBody,
  javascriptExecuted,
  unescapedMarkup,
  actualBehavior,
}) {
  const finding = analyzeResponse({
    category,
    payload,
    body,
    baselineBody,
    status,
    baselineStatus,
    javascriptExecuted,
    unescapedMarkup,
  });
  return {
    ...finding,
    target: target.name,
    url: sanitizeUrl(target.url),
    parameter,
    expectedBehavior: finding.expectedBehavior,
    actualBehavior: actualBehavior || finding.actualBehavior,
  };
}

// Passive review of one ordinary response. Missing hardening is reported for review; only a
// session cookie that scripts or plain HTTP can read is treated as a failure.
function analyzeHeaders({ url, headers }) {
  const isHttps = new URL(url).protocol === "https:";
  const valueOf = (name) =>
    headers
      .filter((header) => header.name.toLowerCase() === name)
      .map((header) => header.value)
      .join(", ");
  const issues = [];
  const add = (type, detail, fails = false) => issues.push({ type, detail, fails });

  const policy = valueOf("content-security-policy");
  if (!policy) {
    add("missing-header", "Content-Security-Policy is not set.");
  }
  if (!/^nosniff$/i.test(valueOf("x-content-type-options"))) {
    add("missing-header", "X-Content-Type-Options is not nosniff.");
  }
  if (!valueOf("x-frame-options") && !/frame-ancestors/i.test(policy)) {
    add("missing-header", "Neither X-Frame-Options nor frame-ancestors is set.");
  }
  if (isHttps && !valueOf("strict-transport-security")) {
    add("missing-header", "Strict-Transport-Security is not set.");
  }
  if (/\d/.test(valueOf("server"))) {
    add("version-disclosure", `Server: ${valueOf("server")}`);
  }
  for (const name of ["x-powered-by", "x-aspnet-version"]) {
    if (valueOf(name)) {
      add("version-disclosure", `${name}: ${valueOf(name)}`);
    }
  }

  for (const { value } of headers.filter((header) => header.name.toLowerCase() === "set-cookie")) {
    const [pair, ...attributes] = value.split(";").map((part) => part.trim());
    const name = pair.split("=")[0];
    const has = (attribute) => attributes.some((item) => item.toLowerCase().split("=")[0] === attribute);
    const missing = [!has("httponly") && "HttpOnly", isHttps && !has("secure") && "Secure"].filter(Boolean);
    const isSession = /sess|sid$|auth|token|jwt/i.test(name) && !/csrf|xsrf/i.test(name);
    if (missing.length > 0) {
      add("cookie-attributes", `Cookie "${name}" lacks ${missing.join(" and ")}.`, isSession);
    }
    if (!has("samesite")) {
      add("cookie-attributes", `Cookie "${name}" does not set SameSite.`);
    }
  }

  const failed = issues.some((issue) => issue.fails);
  return {
    result: failed ? "FAIL" : issues.length > 0 ? "NEEDS REVIEW" : "PASS",
    severity: failed ? "Medium" : issues.length > 0 ? "Low" : "Informational",
    evidence: issues.length
      ? issues.map(({ type, detail }) => ({ type, detail: redactSecrets(detail) }))
      : [{ type: "headers-inspected", detail: "No configured header or cookie issue was found." }],
  };
}

module.exports = {
  accessControlChecks,
  analyzeHeaders,
  analyzeResponse,
  createFinding,
  loadSecurityConfig,
  redactSecrets,
  sanitizeUrl,
  validateTargets,
};
