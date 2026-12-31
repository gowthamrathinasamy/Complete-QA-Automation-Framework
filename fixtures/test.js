const { test: base, expect } = require("@playwright/test");
const { getAppUrl } = require("../config/env");
const { CartPage } = require("../pages/cartPage/cartPage");
const { LoginPage } = require("../pages/loginPage/loginPage");
const { ProductsPage } = require("../pages/productsPage/productsPage");
const { getCustomer } = require("../utils/excelReader");
const { redactSecrets } = require("../utils/security/securityChecks");

const test = base.extend({
  // Records browser-side problems and attaches them to the report only when a test fails.
  page: async ({ page }, use, testInfo) => {
    const events = [];
    page.on("console", (message) => {
      if (message.type() === "error") {
        events.push(`[console] ${message.text()}`);
      }
    });
    page.on("pageerror", (error) => events.push(`[pageerror] ${error.message}`));
    page.on("requestfailed", (request) => {
      events.push(`[requestfailed] ${request.method()} ${request.url()} ${request.failure()?.errorText || ""}`);
    });

    await use(page);

    if (testInfo.status !== testInfo.expectedStatus && events.length > 0) {
      await testInfo.attach("browser-diagnostics.txt", {
        body: redactSecrets(events.join("\n")),
        contentType: "text/plain",
      });
    }
  },

  loginPage: async ({ page }, use) => {
    await use(new LoginPage(page));
  },
  productsPage: async ({ page }, use) => {
    await use(new ProductsPage(page));
  },
  cartPage: async ({ page }, use) => {
    await use(new CartPage(page));
  },
});

// Tests that start signed in. Each worker logs in once, on first use, and every test receives
// its own browser context seeded from that state, so carts and sessions are never shared.
const customerTest = test.extend({
  customerSession: [
    async ({ browser }, use) => {
      const customer = getCustomer();
      const context = await browser.newContext({ baseURL: getAppUrl() });
      // The timeouts in playwright.config.js do not apply to contexts created here. Without
      // these, a stalled login reports only that the fixture timed out, not which step.
      context.setDefaultTimeout(15000);
      context.setDefaultNavigationTimeout(30000);
      let state;
      try {
        const loginPage = new LoginPage(await context.newPage());
        await loginPage.goto();
        await loginPage.login(customer.username, customer.password);
        await loginPage.expectAuthenticated(customer.landing);
        state = await context.storageState();
      } finally {
        await context.close();
      }
      await use(state);
    },
    { scope: "worker", timeout: 60000 },
  ],
  storageState: async ({ customerSession }, use) => {
    await use(customerSession);
  },
});

module.exports = { test, customerTest, expect };
