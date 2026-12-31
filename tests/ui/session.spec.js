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
