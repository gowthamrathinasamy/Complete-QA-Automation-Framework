const { contentTokens } = require("./text");

// BM25 ranking over a small in-memory document set.
function createRetriever(documents, { k1 = 1.5, b = 0.75 } = {}) {
  const indexed = documents.map((document) => {
    const tokens = contentTokens(`${document.title} ${document.text}`);
    const counts = new Map();
    for (const token of tokens) {
      counts.set(token, (counts.get(token) || 0) + 1);
    }
    return { document, counts, length: tokens.length };
  });
  const averageLength = indexed.reduce((sum, entry) => sum + entry.length, 0) / indexed.length;

  function inverseFrequency(token) {
    const matches = indexed.filter((entry) => entry.counts.has(token)).length;
    return Math.log(1 + (indexed.length - matches + 0.5) / (matches + 0.5));
  }

  return function search(query, limit = 3) {
    const tokens = [...new Set(contentTokens(query))];
    return indexed
      .map(({ document, counts, length }) => ({
        document,
        score: tokens.reduce((sum, token) => {
          const count = counts.get(token) || 0;
          const saturation = (count * (k1 + 1)) / (count + k1 * (1 - b + (b * length) / averageLength));
          return sum + inverseFrequency(token) * saturation;
        }, 0),
      }))
      .filter((result) => result.score > 0)
      .sort((left, right) => right.score - left.score)
      .slice(0, limit);
  };
}

module.exports = { createRetriever };
