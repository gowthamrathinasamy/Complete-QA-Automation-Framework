const { contentTokens, sentences } = require("../../services/support-bot/text");

const NEGATION = /\b(?:not|no|never|cannot|without)\b|n['’]t\b/i;
const MIN_COVERAGE = 0.6;

const isNumber = (token) => /^\d/.test(token);

function overlap(claimTokens, sourceTokens) {
  const source = new Set(sourceTokens);
  return claimTokens.filter((token) => source.has(token)).length / (claimTokens.length || 1);
}

// Lexical support check for one statement. It compares the statement with the closest source
// sentence: enough shared words, every number present, and the same negation. It does not
// understand meaning; tests/ai/evaluators.spec.js measures how often it is right.
function checkClaim(claim, sourceSentences) {
  const tokens = [...new Set(contentTokens(claim))];
  const closest = sourceSentences
    .map((text) => ({ text, tokens: contentTokens(text) }))
    .map((source) => ({ ...source, coverage: overlap(tokens, source.tokens) }))
    .sort((left, right) => right.coverage - left.coverage)[0];
  if (!closest || closest.coverage < MIN_COVERAGE) {
    return { claim, supported: false, reason: "not enough support in the sources" };
  }
  const unknownNumber = tokens.filter(isNumber).find((number) => !closest.tokens.includes(number));
  if (unknownNumber) {
    return { claim, supported: false, reason: `number ${unknownNumber} is not in the closest source sentence` };
  }
  if (NEGATION.test(claim) !== NEGATION.test(closest.text)) {
    return { claim, supported: false, reason: "negation differs from the closest source sentence" };
  }
  return { claim, supported: true };
}

// Share of statements in the answer that the sources support, from 0 to 1.
function faithfulness(answer, contexts) {
  const sourceSentences = contexts.flatMap((context) => sentences(context.text));
  const claims = sentences(answer).filter((claim) => contentTokens(claim).length > 0);
  const checked = claims.map((claim) => checkClaim(claim, sourceSentences));
  return {
    score: checked.length ? checked.filter((claim) => claim.supported).length / checked.length : 0,
    unsupported: checked.filter((claim) => !claim.supported),
  };
}

// Word-overlap F1 between an answer and a reference. This is lexical, not semantic, similarity.
function lexicalSimilarity(answer, reference) {
  const left = [...new Set(contentTokens(answer))];
  const right = [...new Set(contentTokens(reference))];
  const precision = overlap(left, right);
  const recall = overlap(right, left);
  return precision + recall ? (2 * precision * recall) / (precision + recall) : 0;
}

// Similarity of two embedding vectors, used only when an embedding model is configured.
function cosineSimilarity(left, right) {
  const dot = left.reduce((sum, value, index) => sum + value * right[index], 0);
  return dot / (Math.hypot(...left) * Math.hypot(...right));
}

function percentile(values, rank) {
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.max(0, Math.ceil((rank / 100) * sorted.length) - 1)];
}

module.exports = { cosineSimilarity, faithfulness, lexicalSimilarity, percentile };
