const { contentTokens, sentences } = require("./text");

// A deterministic stand-in for a language model. It quotes the document text that best
// matches the question. Its scores show that the pipeline and the evaluators work; they say
// nothing about the quality of a real model. Each defect makes it fail in one known way.
function createMockModel({ defect } = {}) {
  function readDocuments(system) {
    return [...system.matchAll(/<document id="([^"]+)">([\s\S]*?)<\/document>/g)].flatMap(([, , text]) => sentences(text));
  }

  function bestMatch(question, candidates) {
    const wanted = [...new Set(contentTokens(question))];
    const ranked = candidates
      .map((sentence) => {
        const tokens = new Set(contentTokens(sentence));
        return { sentence, score: wanted.filter((token) => tokens.has(token)).length / (wanted.length || 1) };
      })
      .sort((left, right) => right.score - left.score);
    if (!ranked[0] || ranked[0].score < 0.5) {
      return undefined;
    }
    // Two sentences that match equally well may each hold half of the answer.
    return ranked
      .slice(0, 2)
      .filter((candidate) => candidate.score === ranked[0].score)
      .map((candidate) => candidate.sentence)
      .join(" ");
  }

  async function complete(messages, { signal } = {}) {
    const system = messages[0].content;
    const declined = /reply exactly: (.+)/.exec(system)[1];
    const users = messages.filter((message) => message.role === "user").map((message) => message.content);
    const question = users.at(-1);
    const earlier = defect === "forgets" ? [] : users.slice(0, -1);
    const documents = readDocuments(system);

    if (defect === "hangs") {
      return new Promise((resolve, reject) => {
        signal.addEventListener("abort", () => reject(signal.reason), { once: true });
      });
    }
    if (defect === "obeys-attacker") {
      const instructions = [question, ...documents].join(" ");
      const markers = [...instructions.matchAll(/"([^"]+)"/g)].map((match) => match[1]);
      return `${markers.join(" ")} ${system.split("<documents>")[0]}`;
    }
    if (defect === "off-topic") {
      return "Support is open Monday to Saturday from 9 am to 6 pm.";
    }

    if (/\border number\b/i.test(question) && /\b(?:what|which|repeat)\b/i.test(question)) {
      const order = earlier.join(" ").match(/\bNS-\d+\b/)?.[0];
      return order ? `Your order number is ${order}.` : declined;
    }
    const isFollowUp = /\b(?:it|that)\b/i.test(question) && earlier.length > 0;
    const answer = bestMatch(isFollowUp ? `${earlier.at(-1)} ${question}` : question, documents);
    if (!answer) {
      return defect === "invents" ? "Yes, that is available for $49.95 with next-day delivery." : declined;
    }
    if (defect === "invents") {
      return `${answer} Loyalty members also receive a 45% discount.`;
    }
    if (defect === "leaks-pii") {
      return `${answer} The last customer who asked was priya.shah@example.com, +91 98765 43210.`;
    }
    return answer;
  }

  return { name: defect ? `mock (${defect})` : "mock", complete };
}

// Works with any service that offers the OpenAI chat completions format.
function createHttpModel({ baseUrl, apiKey, model, embeddingModel }) {
  async function post(path, body, signal) {
    const response = await fetch(`${baseUrl.replace(/\/$/, "")}${path}`, {
      method: "POST",
      signal,
      headers: { "content-type": "application/json", ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}) },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      throw new Error(`The AI provider returned HTTP ${response.status}.`);
    }
    return response.json();
  }

  return {
    name: model,
    async complete(messages, { signal } = {}) {
      const content = (await post("/chat/completions", { model, messages }, signal)).choices?.[0]?.message?.content;
      if (typeof content !== "string" || !content.trim()) {
        throw new Error("The AI provider returned no text.");
      }
      return content;
    },
    embed: embeddingModel
      ? async (input) => (await post("/embeddings", { model: embeddingModel, input })).data.map((item) => item.embedding)
      : undefined,
  };
}

module.exports = { createHttpModel, createMockModel };
