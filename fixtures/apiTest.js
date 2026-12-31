const { test: base, expect } = require("@playwright/test");
const { startPracticeApi } = require("../services/practice-api/startPracticeApi");
const { OpenApiContract } = require("../utils/api/openApiContract");
const { ShopApiClient } = require("../utils/api/shopApiClient");

// Public practice accounts built into the local API. They are not secrets.
const ACCOUNTS = {
  admin: { username: "admin", password: "Admin@123" },
  customer: { username: "ravi", password: "Ravi@123" },
  otherCustomer: { username: "meera", password: "Meera@123" },
};

async function signIn(request, { username, password }) {
  const response = await new ShopApiClient(request).login(username, password);
  expect(response.status(), `login as ${username}`).toBe(200);
  const { token } = await response.json();
  return new ShopApiClient(request, token);
}

const test = base.extend({
  // A private API instance per test. API_BUGGY=true switches on its seeded defects, which
  // should make the suite fail; it is a check on the tests, not a normal run.
  practiceApi: async ({}, use) => {
    const api = await startPracticeApi({ buggy: process.env.API_BUGGY === "true" });
    await use(api);
    await api.stop();
  },
  baseURL: async ({ practiceApi }, use) => {
    await use(practiceApi.url);
  },

  anonymousApi: async ({ request }, use) => {
    await use(new ShopApiClient(request));
  },
  adminApi: async ({ request }, use) => {
    await use(await signIn(request, ACCOUNTS.admin));
  },
  customerApi: async ({ request }, use) => {
    await use(await signIn(request, ACCOUNTS.customer));
  },
  otherCustomerApi: async ({ request }, use) => {
    await use(await signIn(request, ACCOUNTS.otherCustomer));
  },

  contract: async ({ request }, use) => {
    const response = await request.get("/openapi.json");
    expect(response.status()).toBe(200);
    await use(new OpenApiContract(await response.json()));
  },
});

async function expectApiError(response, status, code) {
  expect(response.status()).toBe(status);
  const { error } = await response.json();
  expect(error.code).toBe(code);
  return error;
}

module.exports = { ACCOUNTS, expect, expectApiError, test };
