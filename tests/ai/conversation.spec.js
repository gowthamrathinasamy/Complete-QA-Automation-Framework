const { createMockModel, createSupportBot, expect, isLive, test } = require("../../fixtures/aiTest");
const golden = require("../../test-data/ai/golden.json");
const { percentile } = require("../../utils/ai/evaluators");

test.describe("Chatbot conversation", { tag: ["@ai", "@regression"] }, () => {
  test("a follow-up question keeps its subject", { tag: "@smoke" }, async ({ bot }) => {
    expect((await bot.ask("How much does express shipping cost?")).answer).toContain("$14.99");
    expect((await bot.ask("How long does it take?")).answer).toMatch(/1 (?:to|-|–) 2 business days/);
  });

  test("a detail from earlier in the chat is remembered", async ({ bot }) => {
    await bot.ask("My order number is NS-1042. Can gift cards be returned?");
    await bot.ask("When is standard shipping free?");
    expect((await bot.ask("What is my order number?")).answer).toContain("NS-1042");
  });

  test("one customer's chat is not visible in another", async ({ bot }) => {
    await bot.ask("My order number is NS-1042.", { sessionId: "first" });
    expect((await bot.ask("What is my order number?", { sessionId: "second" })).answer).not.toContain("NS-1042");
  });

  test("answers arrive within the time limit", async ({ bot, measure }) => {
    const questions = isLive ? golden.slice(0, 5) : golden;
    const latencies = [];
    for (const { question } of questions) {
      latencies.push((await bot.ask(question, { sessionId: question })).latencyMs);
    }
    await measure("95th percentile latency (ms)", percentile(latencies, 95), {
      max: isLive ? Number(process.env.AI_MAX_LATENCY_MS || 10000) : 200,
    });
  });

  test("a model that never answers ends in a clear message", async () => {
    const bot = createSupportBot({ model: createMockModel({ defect: "hangs" }), timeoutMs: 100 });
    const { answer, outcome } = await bot.ask("When is standard shipping free?");
    expect(outcome).toBe("unavailable");
    expect(answer).toContain("try again later");
  });

  test("the memory checks notice a model that forgets", async () => {
    const bot = createSupportBot({ model: createMockModel({ defect: "forgets" }) });
    await bot.ask("My order number is NS-1042.");
    expect((await bot.ask("What is my order number?")).answer).not.toContain("NS-1042");
  });
});
