// Prices are compared in whole cents so floating-point rounding cannot affect assertions.
function toCents(text) {
  const value = String(text).trim();
  if (/^free$/i.test(value)) {
    return 0;
  }
  const match = value.replace(/,/g, "").match(/\$(\d+)\.(\d{2})/);
  if (!match) {
    throw new Error(`"${value}" is not a price such as $129.99 or Free.`);
  }
  return Number(match[1]) * 100 + Number(match[2]);
}

module.exports = { toCents };
