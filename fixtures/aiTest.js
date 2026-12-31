const { test: base, expect } = require("@playwright/test");
const { createHttpModel, createMockModel } = require("../services/support-bot/models");
const { createSupportBot } = require("../services/support-bot/supportBot");

const isLive = process.env.AI_LIVE_OPT_IN === "true";

const test = base.extend({
  // The model under test: the mock by default, a real one only through npm run test:ai:live.
  model: async ({}, use) => {
    await use(
      isLive
        ? createHttpModel({
            baseUrl: process.env.AI_BASE_URL,
            apiKey: process.env.AI_API_KEY,
            model: process.env.AI_MODEL,
            embeddingModel: process.env.AI_EMBEDDING_MODEL,
          })
        : createMockModel(),
    );
  },
  bot: async ({ model }, use) => {
    await use(createSupportBot({ model }));
  },
  // Records a score in the report, then checks it against its limit.
  measure: async ({ model }, use, testInfo) => {
    await use(async (metric, score, { min, max, detail, modelName = model.name }) => {
      const passed = (min === undefined || score >= min) && (max === undefined || score <= max);
      const limit = min === undefined ? `at most ${max}` : `at least ${min}`;
      await testInfo.attach("ai-metric.json", {
        body: JSON.stringify({ metric, model: modelName, score, limit, passed, test: testInfo.title, detail }),
        contentType: "application/json",
      });
      expect.soft(passed, `${metric} is ${score}, expected ${limit}. ${JSON.stringify(detail ?? "")}`).toBe(true);
    });
  },
});

module.exports = { createMockModel, createSupportBot, expect, isLive, test };
