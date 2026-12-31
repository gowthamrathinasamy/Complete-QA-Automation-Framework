const { test, customerTest, expect } = require("../../fixtures/test");

const LOGIN_URL = /\/shop\/?(?:[?#]|$)/;

test(
  "signed-out visitor is sent from the cart to login",
  { tag: ["@ui", "@regression"] },
  async ({ page, cartPage, loginPage }) => {
    await cartPage.goto();
    await expect(page).toHaveURL(LOGIN_URL);
    await expect(loginPage.usernameLocator).toBeVisible();
  },
);

customerTest(
  "a customer is refused on the store manager page",
  { tag: ["@ui", "@security", "@regression"] },
  async ({ page }) => {
    await page.goto("/shop/admin");
    await expect(page.getByTestId("access-denied")).toBeVisible();
  },
);

customerTest(
  "logging out ends the session",
  { tag: ["@ui", "@smoke"] },
  async ({ page, cartPage, loginPage, productsPage }) => {
    await productsPage.goto();
    await productsPage.logOut();
    await expect(page).toHaveURL(LOGIN_URL);
    await expect(loginPage.usernameLocator).toBeVisible();

    await cartPage.goto();
    await expect(page).toHaveURL(LOGIN_URL);
    await expect(loginPage.usernameLocator).toBeVisible();
  },
);
