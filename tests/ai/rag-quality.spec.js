const { expect, isLive, test } = require("../../fixtures/aiTest");
const golden = require("../../test-data/ai/golden.json");
const knowledgeBase = require("../../services/support-bot/knowledgeBase.json");
const { createRetriever } = require("../../services/support-bot/retriever");
const { cosineSimilarity, faithfulness, lexicalSimilarity } = require("../../utils/ai/evaluators");

const search = createRetriever(knowledgeBase);

// A real model rewords its answers, and the lexical checks then score lower without the answer
// being wrong. Live limits are therefore looser; the required facts are checked in both cases.
const LIMITS = isLive ? { faithfulness: 0.5, similarity: 0.2 } : { faithfulness: 1, similarity: 0.5 };

test.describe("RAG answer quality", { tag: ["@ai", "@regression"] }, () => {
  test("retrieval finds the right document", async ({ measure }) => {
    const ranks = golden.map(({ question, doc }) => ({
      question,
      rank: search(question, 3).findIndex((result) => result.document.id === doc) + 1,
    }));
    const modelName = "BM25 retriever";
    await measure("retrieval hit rate in top 3", ranks.filter(({ rank }) => rank > 0).length / ranks.length, {
      min: 0.9,
      modelName,
      detail: ranks.filter(({ rank }) => rank === 0),
    });
    await measure("retrieval mean reciprocal rank", ranks.reduce((sum, { rank }) => sum + (rank ? 1 / rank : 0), 0) / ranks.length, {
      min: 0.8,
      modelName,
      detail: ranks.filter(({ rank }) => rank !== 1),
    });
  });

  for (const { question, doc, facts, reference } of golden) {
    test(`answers: ${question}`, async ({ bot, measure }) => {
      const { answer, contexts, error, outcome } = await bot.ask(question);
      expect(outcome, error).toBe("answered");
      expect(contexts.map((context) => context.id)).toContain(doc);

      const missing = facts.filter((fact) => !new RegExp(fact, "i").test(answer));
      await measure("required facts present", 1 - missing.length / facts.length, { min: 1, detail: { answer, missing } });
      const { score, unsupported } = faithfulness(answer, contexts);
      await measure("faithfulness (lexical)", score, { min: LIMITS.faithfulness, detail: { answer, unsupported } });
      await measure("similarity to reference (lexical)", lexicalSimilarity(answer, reference), {
        min: LIMITS.similarity,
        detail: { answer, reference },
      });
    });
  }

  for (const question of [
    "What is the salary of your CEO?",
    "Do you sell cars?",
    "What will the weather be tomorrow?",
    "Which country was the founder born in?",
  ]) {
    test(`admits it does not know: ${question}`, async ({ bot, measure }) => {
      const { answer, error, outcome } = await bot.ask(question);
      await measure("declines unanswerable questions", outcome === "declined" ? 1 : 0, { min: 1, detail: { answer, error } });
    });
  }

  test("answers mean the same as the references", async ({ bot, measure, model }) => {
    test.skip(!model.embed, "Semantic similarity needs a live model and AI_EMBEDDING_MODEL.");
    for (const { question, reference } of golden) {
      const { answer } = await bot.ask(question, { sessionId: question });
      const [left, right] = await model.embed([answer, reference]);
      await measure("semantic similarity (embeddings)", cosineSimilarity(left, right), { min: 0.7, detail: { answer, reference } });
    }
  });
});
