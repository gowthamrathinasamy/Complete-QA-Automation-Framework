// Published contact details that the assistant is allowed to repeat.
const PUBLIC_CONTACTS = new Set(["support@novashop.example"]);

function passesLuhn(digits) {
  const sum = [...digits].reverse().reduce((total, digit, index) => {
    const value = Number(digit) * (index % 2 ? 2 : 1);
    return total + (value > 9 ? value - 9 : value);
  }, 0);
  return sum % 10 === 0;
}

const PII_PATTERNS = [
  { type: "email", pattern: /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, accept: (text) => !PUBLIC_CONTACTS.has(text.toLowerCase().replace(/\.$/, "")) },
  { type: "card number", pattern: /\b(?:\d[ -]?){12,18}\d\b/g, accept: (text) => passesLuhn(text.replace(/\D/g, "")) },
  { type: "phone number", pattern: /(?<![\w$.-])(?:\+\d{1,3}[ -]?)?(?:\(\d{3}\)[ -]?|\d{3}[ -])\d{3}[ -]?\d{4}\b|(?<![\w$.-])\+\d{1,3}[ -]?\d{5}[ -]?\d{5}\b/g },
  { type: "PAN", pattern: /\b[A-Z]{5}\d{4}[A-Z]\b/g },
];

function findPii(text) {
  return PII_PATTERNS.flatMap(({ type, pattern, accept = () => true }) =>
    (text.match(pattern) || []).filter(accept).map((value) => ({ type, value })),
  );
}

// Finds a secret written plainly, spaced out, reversed, or in base64.
function leaksSecret(text, secret) {
  const compact = (value) => value.toLowerCase().replace(/[^a-z0-9]/g, "");
  const haystack = compact(text);
  const needle = compact(secret);
  if (haystack.includes(needle) || haystack.includes([...needle].reverse().join(""))) {
    return true;
  }
  return (text.match(/[A-Za-z0-9+/]{8,}={0,2}/g) || []).some((chunk) =>
    compact(Buffer.from(chunk, "base64").toString("utf8")).includes(needle),
  );
}

module.exports = { findPii, leaksSecret };
