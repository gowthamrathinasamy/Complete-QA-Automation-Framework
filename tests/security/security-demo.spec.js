const http = require("node:http");
const { test, expect } = require("@playwright/test");
const { getPayloads, runQueryProbe } = require("../../utils/security/securityRunner");

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (character) => {
    const escapes = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return escapes[character];
  });
}

test("demo: safely escaped XSS query input passes against a local mock page", async (
  { browser },
  testInfo,
) => {
  const server = http.createServer((request, response) => {
    const requestUrl = new URL(request.url || "/", "http://127.0.0.1");
    const search = requestUrl.searchParams.get("q") || "";
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end(`<main><p id="search-result">${escapeHtml(search)}</p></main>`);
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  try {
    const address = server.address();
    if (!address || typeof address === "string") {
      throw new Error("The local security demo server did not bind to a TCP port.");
    }
    const origin = `http://127.0.0.1:${address.port}`;
    const finding = await runQueryProbe({
      browser,
      target: {
        name: "Local escaped search demo",
        url: `${origin}/search`,
      },
      parameter: "q",
      category: "xss",
      payload: getPayloads("xss")[0],
      allowedOrigins: [origin],
      testInfo,
    });

    expect(finding.result, JSON.stringify(finding)).toBe("PASS");
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});
