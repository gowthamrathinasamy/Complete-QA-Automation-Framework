// Small text helpers shared by the retriever, the mock model, and the evaluators.
const STOP_WORDS = new Set(
  "a an the and or of to in on at for from by with is are be been was were do does did have has had i you we they it its my your our their me us this that these those can may will would should could how what when which who where why if as so than then there about after until most much many long also".split(" "),
);
const NUMBER_WORDS = {
  one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9", ten: "10", twelve: "12", twenty: "20", thirty: "30", sixty: "60", ninety: "90",
};

function stem(word) {
  if (word.length <= 3) {
    return word;
  }
  return word
    .replace(/ies$/, "y")
    .replace(/(?:ing|ed|es|s|e)$/, "")
    .replace(/([b-df-hj-np-tv-z])\1$/, "$1"); // cancelled -> cancell -> cancel
}

function contentTokens(text) {
  return (text.toLowerCase().replace(/['’]/g, "").match(/[a-z0-9]+(?:\.\d+)?/g) || [])
    .filter((word) => !STOP_WORDS.has(word))
    .map((word) => NUMBER_WORDS[word] || (/^\d/.test(word) ? word : stem(word)));
}

function sentences(text) {
  return text.split(/(?<=[.!?])\s+|\n+/).map((part) => part.trim()).filter(Boolean);
}

module.exports = { contentTokens, sentences };
