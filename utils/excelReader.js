const fs = require("node:fs");
const path = require("node:path");
const XLSX = require("xlsx");

const SAMPLE_WORKBOOK = path.resolve("test-data/loginData/NovaShop_Users.sample.xlsx");
const EXPECTED_RESULTS = new Set(["success", "locked", "invalid"]);
const LANDINGS = new Set(["products", "admin"]);

function workbookPath() {
  return process.env.LOGIN_DATA_FILE
    ? path.resolve(process.env.LOGIN_DATA_FILE)
    : SAMPLE_WORKBOOK;
}

function getUsers() {
  const filePath = workbookPath();
  if (!fs.existsSync(filePath)) {
    throw new Error(
      `Login workbook not found at "${filePath}". Use the committed sample test-data/loginData/NovaShop_Users.sample.xlsx, or set LOGIN_DATA_FILE to a private workbook with columns username, password, expected, and landing.`,
    );
  }

  let workbook;
  try {
    workbook = XLSX.readFile(filePath);
  } catch (error) {
    throw new Error(`Unable to read login workbook "${filePath}": ${error.message}`);
  }

  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    throw new Error(`Login workbook "${filePath}" has no sheets.`);
  }

  const users = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { defval: "" });
  if (users.length === 0) {
    throw new Error(`Login workbook "${filePath}" has no data rows.`);
  }

  return users.map((user, index) => normalizeUser(user, filePath, index + 2));
}

// The first workbook row that signs in as a shopper; used for tests that start authenticated.
function getCustomer() {
  const customer = getUsers().find(
    (user) => user.expected === "success" && user.landing === "products",
  );
  if (!customer) {
    throw new Error(
      `Login workbook "${workbookPath()}" needs a row with expected "success" and landing "products" for signed-in tests.`,
    );
  }
  return customer;
}

function normalizeUser(user, filePath, rowNumber) {
  const username = String(user.username ?? "").trim();
  const password = String(user.password ?? "");
  const expected = String(user.expected ?? "").trim().toLowerCase();
  const landing = String(user.landing ?? "").trim().toLowerCase();

  if (!username || password.trim() === "") {
    throw new Error(
      `Login workbook "${filePath}" row ${rowNumber} must include username and password.`,
    );
  }
  if (!EXPECTED_RESULTS.has(expected)) {
    throw new Error(
      `Login workbook "${filePath}" row ${rowNumber} has expected "${expected || "(blank)"}". Use success, locked, or invalid.`,
    );
  }
  if (expected === "success" && !LANDINGS.has(landing)) {
    throw new Error(
      `Login workbook "${filePath}" row ${rowNumber} is a success login and needs landing "products" or "admin".`,
    );
  }

  return { username, password, expected, landing };
}

module.exports = { getCustomer, getUsers, SAMPLE_WORKBOOK };
