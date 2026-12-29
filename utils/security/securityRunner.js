const payloads = require("./payloads");
const { createFinding, sanitizeUrl } = require("./securityChecks");

function secretSafeUrl(value) {
  return sanitizeUrl(value);
}

async function attachFinding(testInfo, finding) {
  await testInfo.attach("security-finding.json", {
    body: Buffer.from(JSON.stringify(finding, null, 2)),
    contentType: "application/json",
  });
  if (finding.result === "NEEDS REVIEW") {
    testInfo.annotations.push({
      type: "security-review",
      description: `${finding.category}: ${finding.actualBehavior}`,
    });
  }
  return finding;
}

async function openPage(browser, target, allowedOrigins, storageState) {
  const context = await browser.newContext({
    ...(storageState ? { storageState } : {}),
    serviceWorkers: "block",
  });
  await context.route("**/*", async (route) => {
    const requestUrl = new URL(route.request().url());
    if (allowedOrigins.includes(requestUrl.origin)) {
      await route.continue();
    } else {
      await route.abort();
    }
  });
  const page = await context.newPage();
  const response = await page.goto(target.url, { waitUntil: "domcontentloaded" });
  return { context, page, response };
}

async function runQueryProbe({ browser, target, parameter, category, payload, allowedOrigins, testInfo }) {
  const { context, page, response } = await openPage(browser, target, allowedOrigins);
  const baselineStatus = response?.status();
  const url = new URL(target.url);
  url.searchParams.set(parameter, payload);
  let probeStatus;
  let body = "";
  let javascriptExecuted = false;
  let unescapedMarkup = false;
  try {
    const probeResponse = await page.goto(url.toString(), { waitUntil: "domcontentloaded" });
    probeStatus = probeResponse?.status();
    if (category === "xss") {
      await page.waitForTimeout(100);
    }
    body = await page.content();
    const rendered = await page.evaluate(() => ({
      canary: document.documentElement.dataset.securityXss === "canary",
      activeMarkup: Boolean(document.querySelector("[onerror], [onload]")),
    }));
    javascriptExecuted = rendered.canary;
    unescapedMarkup = rendered.activeMarkup;
    const finding = createFinding({
      category,
      target: { ...target, url: url.toString() },
      parameter,
      payload,
      status: probeStatus,
      baselineStatus,
      body,
      javascriptExecuted,
      unescapedMarkup,
    });
    return await attachFinding(testInfo, finding);
  } finally {
    await context.close();
  }
}

async function runInputProbe({ browser, target, input, category, payload, allowedOrigins, testInfo }) {
  const { context, page, response } = await openPage(browser, target, allowedOrigins);
  const baselineStatus = response?.status();
  let probeStatus = baselineStatus;
  page.on("response", (nextResponse) => {
    if (nextResponse.request().isNavigationRequest()) {
      probeStatus = nextResponse.status();
    }
  });
  try {
    const field = page.locator(input.selector);
    if (input.control === "select") {
      await field.selectOption({ label: payload });
    } else {
      await field.fill(payload);
    }
    if (input.submitSelector && input.safeToSubmit === true) {
      await page.locator(input.submitSelector).click();
      await page.waitForTimeout(150);
    }
    if (category === "xss") {
      await page.waitForTimeout(100);
    }

    const rendered = await page.evaluate(() => ({
      html: document.documentElement.innerHTML,
      canary: document.documentElement.dataset.securityXss === "canary",
      activeMarkup: Boolean(document.querySelector("[onerror], [onload]")),
    }));
    const finding = createFinding({
      category,
      target,
      parameter: input.name,
      payload,
      status: probeStatus,
      baselineStatus,
      body: rendered.html,
      javascriptExecuted: rendered.canary,
      unescapedMarkup: rendered.activeMarkup,
      actualBehavior: input.submitSelector
        ? `Control submitted; latest page response was HTTP ${probeStatus || "unknown"}.`
        : "Control exercised without submission; server-side behavior was not exercised.",
    });
    if (!input.submitSelector && finding.result !== "FAIL") {
      finding.result = "NEEDS REVIEW";
      finding.severity = "Medium";
      finding.evidence.push({
        type: "server-side-not-tested",
        detail: "The field was exercised without submitting the form; server-side handling needs a separately approved read-only submission.",
      });
    }
    return await attachFinding(testInfo, finding);
  } finally {
    await context.close();
  }
}

async function runApiProbe({
  request,
  target,
  endpoint,
  parameter,
  category,
  payload,
  testInfo,
}) {
  const endpointUrl = new URL(endpoint.url);
  const method = (endpoint.method || "GET").toUpperCase();
  let response;
  let body = "";
  const options = { maxRedirects: 0, timeout: 10000 };
  if (endpoint.queryParams?.includes(parameter)) {
    endpointUrl.searchParams.set(parameter, payload);
  }
  if (method === "POST") {
    options.data = {
      ...endpoint.body,
      ...(endpoint.bodyParams?.includes(parameter) ? { [parameter]: payload } : {}),
    };
    options.headers = { "content-type": "application/json" };
  }
  response = await request.fetch(endpointUrl.toString(), {
    ...options,
    method,
  });
  body = await response.text();
  const contentType = response.headers()["content-type"] || "";
  const unescapedMarkup =
    /(?:text\/html|application\/xhtml\+xml)/i.test(contentType) &&
    /<(?:img|svg)\b[^>]*\bon(?:error|load)\s*=/i.test(body);
  const finding = createFinding({
    category,
    target: { name: `${target.name}/${endpoint.name}`, url: endpointUrl.toString() },
    parameter,
    payload,
    status: response.status(),
    body,
    unescapedMarkup,
    actualBehavior: `API returned HTTP ${response.status()}${contentType ? ` (${contentType})` : ""}.`,
  });
  return attachFinding(testInfo, finding);
}

async function runAccessControlProbe({ browser, target, allowedOrigins, testInfo }) {
  const { context, page, response } = await openPage(
    browser,
    target,
    allowedOrigins,
    target.accessControl.storageState,
  );
  try {
    const expected = target.accessControl.expectedDenied;
    const deniedByStatus = expected.statusCodes?.includes(response?.status()) || false;
    const deniedByUrl =
      expected.urlPattern && new RegExp(expected.urlPattern).test(page.url());
    const deniedBySelector = expected.selector && (await page.locator(expected.selector).isVisible());
    const denied = Boolean(deniedByStatus || deniedByUrl || deniedBySelector);
    const result = denied
      ? "PASS"
      : response?.status() >= 500
        ? "NEEDS REVIEW"
        : "FAIL";
    const finding = {
      category: target.accessControl.storageState
        ? "authorization"
        : "authentication",
      target: target.name,
      url: secretSafeUrl(target.url),
      parameter: target.accessControl.storageState ? "lower-privilege session" : "anonymous session",
      payload: "[no credentials]",
      expectedBehavior: "The protected resource is denied using the configured status, URL, or page indicator.",
      actualBehavior: `HTTP ${response?.status() ?? "no response status"} at ${secretSafeUrl(page.url())}.`,
      evidence: denied
        ? [{ type: "access-denied", detail: "A configured denial signal was observed." }]
        : [{ type: "resource-accessible", detail: "No configured denial signal was observed." }],
      severity: result === "FAIL" ? "High" : result === "NEEDS REVIEW" ? "Medium" : "Informational",
      result,
    };
    return await attachFinding(testInfo, finding);
  } finally {
    await context.close();
  }
}

function getPayloads(category) {
  return payloads[category] || [];
}

module.exports = {
  attachFinding,
  getPayloads,
  runAccessControlProbe,
  runApiProbe,
  runInputProbe,
  runQueryProbe,
};
