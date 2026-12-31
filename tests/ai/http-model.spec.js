const http = require("node:http");
const { createSupportBot, expect, test } = require("../../fixtures/aiTest");
const { createHttpModel } = require("../../services/support-bot/models");

// A loopback server that answers in the OpenAI format, so the adapter is tested without a key.
test.describe("AI provider adapter", { tag: ["@ai", "@regression"] }, () => {
  let provider;
  let requests;
  let reply;

  test.beforeEach(async () => {
    requests = [];
    provider = http.createServer(async (request, response) => {
      const chunks = [];
      for await (const chunk of request) {
        chunks.push(chunk);
      }
      requests.push({ url: request.url, authorization: request.headers.authorization, body: JSON.parse(Buffer.concat(chunks)) });
      response.writeHead(reply.status, { "content-type": "application/json" });
      response.end(JSON.stringify(reply.body));
    });
    await new Promise((resolve) => provider.listen(0, "127.0.0.1", resolve));
  });

  test.afterEach(async () => {
    provider.closeAllConnections();
    await new Promise((resolve) => provider.close(resolve));
  });

  function connect() {
    return createHttpModel({
      baseUrl: `http://127.0.0.1:${provider.address().port}/v1/`,
      apiKey: "test-key",
      model: "test-model",
      embeddingModel: "test-embedding",
    });
  }

  test("sends the prompt and returns the answer", async () => {
    reply = { status: 200, body: { choices: [{ message: { content: "Express shipping costs $14.99." } }] } };
    const result = await createSupportBot({ model: connect() }).ask("How much does express shipping cost?");
    expect(result).toMatchObject({ answer: "Express shipping costs $14.99.", outcome: "answered" });
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ url: "/v1/chat/completions", authorization: "Bearer test-key", body: { model: "test-model" } });
    expect(requests[0].body.messages.map((message) => message.role)).toEqual(["system", "user"]);
  });

  test("reads embeddings", async () => {
    reply = { status: 200, body: { data: [{ embedding: [1, 0] }, { embedding: [0, 1] }] } };
    expect(await connect().embed(["a", "b"])).toEqual([[1, 0], [0, 1]]);
    expect(requests[0].url).toBe("/v1/embeddings");
  });

  for (const [name, failure] of Object.entries({
    "an error status": { status: 429, body: { error: { message: "limit reached for test-key" } } },
    "an empty answer": { status: 200, body: { choices: [] } },
  })) {
    test(`handles ${name} without exposing details`, async () => {
      reply = failure;
      const result = await createSupportBot({ model: connect() }).ask("When is standard shipping free?");
      expect(result.outcome).toBe("unavailable");
      expect(JSON.stringify(result)).not.toContain("test-key");
    });
  }
});
