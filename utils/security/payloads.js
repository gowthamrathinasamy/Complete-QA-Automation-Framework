const payloads = {
  sql: [
    "'",
    '"',
    "1' AND '1'='2",
    "') AND ('1'='2",
  ],
  xss: [
    '<img src="data:image/png;base64,invalid" onerror="document.documentElement.dataset.securityXss=\'canary\'">',
    '<svg onload="document.documentElement.dataset.securityXss=\'canary\'"></svg>',
  ],
  validation: [
    "'",
    '"',
    "<>&",
    "",
    "   ",
    "A".repeat(4096),
    "not-a-number",
  ],
};

module.exports = payloads;
