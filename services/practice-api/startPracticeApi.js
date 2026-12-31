const http = require("node:http");

// Runs the vendored practice API in this process on a free loopback port. Each caller gets its
// own data, and advanceClock() moves only the server's clock so expiry tests need no waiting.
async function startPracticeApi({ buggy = false } = {}) {
  const { createApi } = await import("./practiceqa-api.mjs");
  let clockOffset = 0;
  const api = createApi({ buggy, now: () => Date.now() + clockOffset });

  const server = http.createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) {
      chunks.push(chunk);
    }
    const url = new URL(request.url, "http://127.0.0.1");
    const result = await api.handle({
      method: request.method,
      path: url.pathname,
      query: url.searchParams,
      headers: request.headers,
      body: Buffer.concat(chunks).toString("utf8"),
    });
    const isText = result.body === undefined || typeof result.body === "string";
    response.writeHead(result.status, result.headers);
    response.end(isText ? result.body : JSON.stringify(result.body));
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  return {
    url: `http://127.0.0.1:${server.address().port}`,
    advanceClock(seconds) {
      clockOffset += seconds * 1000;
    },
    async stop() {
      const closed = new Promise((resolve) => server.close(resolve));
      server.closeAllConnections();
      await closed;
    },
  };
}

module.exports = { startPracticeApi };
