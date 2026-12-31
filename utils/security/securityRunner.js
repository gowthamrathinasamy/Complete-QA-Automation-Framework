const payloads = require("./payloads");
const { analyzeHeaders, createFinding, sanitizeUrl } = require("./securityChecks");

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

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const MAX_REDIRECTS = 10;
// Matches only elements built from this module's own XSS payloads.
const INJECTED_MARKUP = '[onerror*="securityXss"], [onload*="securityXss"]';

function isAllowed(value, allowedOrigins) {
  const url = new URL(value);
  const protocol = { "ws:": "http:", "wss:": "https:" }[url.protocol] || url.protocol;
  return allowedOrigins.includes(`${protocol}//${url.host}`);
}

// Follows a redirect chain one hop at a time. Returns null as soon as a hop leaves the allowlist.
async function followRedirects(context, firstResponse, requestUrl, allowedOrigins) {
  let response = firstResponse;
  let url = requestUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const { location } = response.headers();
    if (!REDIRECT_STATUSES.has(response.status()) || !location) {
      return response;
    }
    url = new URL(location, url).toString();
    if (!isAllowed(url, allowedOrigins)) {
      return null;
    }
    response = await context.request.get(url, { maxRedirects: 0 });
  }
  return null;
}

// Playwright does not call route handlers for redirected requests, so each response is fetched
// here without following redirects and the whole chain is checked before the browser may use it.
async function handleRoute(route, context, allowedOrigins) {
  const request = route.request();
  if (!isAllowed(request.url(), allowedOrigins)) {
    return route.abort();
  }
  const response = await route.fetch({ maxRedirects: 0 });
  const final = await followRedirects(context, response, request.url(), allowedOrigins);
  if (!final) {
    return route.abort("blockedbyclient");
  }
  if (final === response) {
    return route.fulfill({ response });
  }
  if (["GET", "HEAD"].includes(request.method())) {
    return route.continue();
  }
  // A write is never sent twice: show the page it redirected to, or stop if it must be resent.
  return [307, 308].includes(response.status()) ? route.abort() : route.fulfill({ response: final });
}

async function navigate(page, url) {
  try {
    return await page.goto(url, { waitUntil: "domcontentloaded" });
  } catch (error) {
    throw new Error(
      `Could not open ${sanitizeUrl(url)}. A redirect to an origin outside SECURITY_ALLOWED_ORIGINS is blocked and also ends here. ${error.message.split("\n")[0].replaceAll(url, sanitizeUrl(url))}`,
    );
  }
}

async function openPage(browser, target, allowedOrigins, storageState) {
  const context = await browser.newContext({
    ...(storageState ? { storageState } : {}),
    serviceWorkers: "block",
  });
  try {
    await context.route("**/*", (route) =>
      handleRoute(route, context, allowedOrigins).catch(() => route.abort().catch(() => {})),
    );
    await context.routeWebSocket(/.*/, (socket) => {
      if (isAllowed(socket.url(), allowedOrigins)) {
        socket.connectToServer();
      } else {
        socket.close();
      }
    });
    const page = await context.newPage();
    const response = await navigate(page, target.url);
    return { context, page, response };
  } catch (error) {
    await context.close();
    throw error;
  }
}

// Every wait here ends on a condition; the timeouts only bound how long it may take.
async function inspectPage(page, category) {
  await page.waitForLoadState("load", { timeout: 5000 }).catch(() => {});
  if (category === "xss") {
    await page
      .waitForFunction(
        (selector) =>
          document.documentElement.dataset.securityXss === "canary" || document.querySelector(selector),
        INJECTED_MARKUP,
        { timeout: 500 },
      )
      .catch(() => {});
  }
  return page.evaluate(
    (selector) => ({
      html: document.documentElement.outerHTML,
      canary: document.documentElement.dataset.securityXss === "canary",
      activeMarkup: Boolean(document.querySelector(selector)),
    }),
    INJECTED_MARKUP,
  );
}

async function runQueryProbe({ browser, target, parameter, category, payload, allowedOrigins, testInfo }) {
  const { context, page, response } = await openPage(browser, target, allowedOrigins);
  try {
    const baseline = await inspectPage(page);
    const url = new URL(target.url);
    url.searchParams.set(parameter, payload);
    const probeResponse = await navigate(page, url.toString());
    const rendered = await inspectPage(page, category);
    const finding = createFinding({
      category,
      target: { ...target, url: url.toString() },
      parameter,
      payload,
      status: probeResponse?.status(),
      baselineStatus: response?.status(),
      body: rendered.html,
      baselineBody: baseline.html,
      javascriptExecuted: rendered.canary,
      unescapedMarkup: rendered.activeMarkup,
    });
    return await attachFinding(testInfo, finding);
  } finally {
    await context.close();
  }
}

// Clicks the approved submit control and returns the page and API responses it caused.
async function submitAndCollect(page, submitSelector) {
  const isRelevant = (response) => ["document", "xhr", "fetch"].includes(response.request().resourceType());
  const responses = [];
  const collect = (response) => {
    if (isRelevant(response)) {
      responses.push(response);
    }
  };
  page.on("response", collect);
  const firstResponse = page.waitForResponse(isRelevant, { timeout: 2000 }).catch(() => null);
  await page.locator(submitSelector).click();
  await firstResponse;
  await page.waitForLoadState("networkidle", { timeout: 2000 }).catch(() => {});
  page.off("response", collect);
  const bodies = await Promise.all(responses.map((response) => response.text().catch(() => "")));
  return {
    status: responses.length ? Math.max(...responses.map((response) => response.status())) : undefined,
    body: bodies.join("\n"),
  };
}

async function runInputProbe({ browser, target, input, category, payload, allowedOrigins, testInfo }) {
  const { context, page, response } = await openPage(browser, target, allowedOrigins);
  try {
    const baseline = await inspectPage(page);
    const field = page.locator(input.selector);
    if (input.control === "select") {
      await field.selectOption({ label: payload });
    } else {
      await field.fill(payload);
    }
    const submits = Boolean(input.submitSelector) && input.safeToSubmit === true;
    const submitted = submits ? await submitAndCollect(page, input.submitSelector) : { body: "" };
    const status = submitted.status ?? response?.status();

    const rendered = await inspectPage(page, category);
    const finding = createFinding({
      category,
      target,
      parameter: input.name,
      payload,
      status,
      baselineStatus: response?.status(),
      body: `${rendered.html}\n${submitted.body}`,
      baselineBody: baseline.html,
      javascriptExecuted: rendered.canary,
      unescapedMarkup: rendered.activeMarkup,
      actualBehavior: !submits
        ? "Control exercised without submission; server-side behavior was not exercised."
        : submitted.status
          ? `Control submitted; highest response status was HTTP ${submitted.status}.`
          : "Control submitted; no page or API response was observed.",
    });
    if (submitted.status === undefined && finding.result !== "FAIL") {
      finding.result = "NEEDS REVIEW";
      finding.severity = "Medium";
      finding.evidence.push({
        type: "server-side-not-tested",
        detail: submits
          ? "Submitting the form caused no server response, so server-side handling was not observed."
          : "The field was exercised without submitting the form; server-side handling needs a separately approved read-only submission.",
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
    /<(?:img|svg)\b[^>]*\bon(?:error|load)\s*=[^>]*securityXss/i.test(body);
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

async function runAccessControlProbe({
  browser,
  target,
  accessControl = target.accessControl,
  allowedOrigins,
  testInfo,
}) {
  const { expectedDenied: expected, role, signedInSelector, storageState } = accessControl;
  const { context, page, response } = await openPage(browser, target, allowedOrigins, storageState);
  try {
    await page.waitForLoadState("load", { timeout: 5000 }).catch(() => {});
    const isDenied = async () =>
      Boolean(expected.statusCodes?.includes(response?.status())) ||
      Boolean(expected.urlPattern && new RegExp(expected.urlPattern).test(page.url())) ||
      Boolean(expected.selector && (await page.locator(expected.selector).first().isVisible()));
    // Client-side guards redirect after load, so allow them a bounded time to act.
    const deadline = Date.now() + 2000;
    let denied = await isDenied();
    while (!denied && Date.now() < deadline) {
      await page.waitForEvent("framenavigated", { timeout: 200 }).catch(() => {});
      denied = await isDenied();
    }

    // An expired session is also sent to the login page, which would look like a correct denial.
    const sessionUnconfirmed =
      denied && storageState && signedInSelector && !(await page.locator(signedInSelector).first().isVisible());

    let result = "FAIL";
    let evidence = { type: "resource-accessible", detail: "No configured denial signal was observed." };
    if (sessionUnconfirmed) {
      result = "NEEDS REVIEW";
      evidence = { type: "session-not-confirmed", detail: "Access was denied, but the signed-in indicator was not visible. The stored session may have expired." };
    } else if (denied) {
      result = "PASS";
      evidence = { type: "access-denied", detail: "A configured denial signal was observed." };
    } else if (response?.status() >= 500) {
      result = "NEEDS REVIEW";
    }
    return await attachFinding(testInfo, {
      category: storageState ? "authorization" : "authentication",
      target: target.name,
      url: sanitizeUrl(target.url),
      parameter: role || (storageState ? "lower-privilege session" : "anonymous session"),
      payload: "[no credentials]",
      expectedBehavior: "The protected resource is denied using the configured status, URL, or page indicator.",
      actualBehavior: `HTTP ${response?.status() ?? "no response status"} at ${sanitizeUrl(page.url())}.`,
      evidence: [evidence],
      severity: { FAIL: "High", "NEEDS REVIEW": "Medium", PASS: "Informational" }[result],
      result,
    });
  } finally {
    await context.close();
  }
}

// Reads one ordinary response. Nothing is injected.
async function runHeaderCheck({ request, target, testInfo }) {
  const response = await request.get(target.url, { maxRedirects: 0, timeout: 10000 });
  return attachFinding(testInfo, {
    category: "disclosure",
    target: target.name,
    url: sanitizeUrl(target.url),
    parameter: "response headers",
    payload: "[none]",
    expectedBehavior: "Protective headers are set, versions are hidden, and session cookies are protected.",
    actualBehavior: `HTTP ${response.status()}`,
    ...analyzeHeaders({ url: target.url, headers: response.headersArray() }),
  });
}

function getPayloads(category) {
  return payloads[category] || [];
}

module.exports = {
  attachFinding,
  getPayloads,
  runAccessControlProbe,
  runApiProbe,
  runHeaderCheck,
  runInputProbe,
  runQueryProbe,
};
