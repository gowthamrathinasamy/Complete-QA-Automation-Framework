const { expect } = require("@playwright/test");
const { getAppUrl } = require("../../config/env");

const AUTHENTICATED_URL = /\/shop\/(?:products|admin)(?:[/?#]|$)/;
const LANDING_URLS = {
  products: /\/shop\/products(?:[/?#]|$)/,
  admin: /\/shop\/admin(?:[/?#]|$)/,
};

class LoginPage {
  constructor(page) {
    this.page = page;
    this.usernameLocator = page.locator("#username");
    this.passwordLocator = page.locator("#password");
    this.signInButtonLocator = page.getByTestId("login-button");
    this.logOutButton = page.getByRole("button", { name: "Log out" });
    this.lockedUserErrorMessage = page.getByText("Sorry, this user has been locked out.");
    this.loginError = page.locator("[data-testid='login-error'], #login-error");
  }

  async goto() {
    await this.page.goto(getAppUrl());
  }

  async login(username, password) {
    await this.usernameLocator.fill(username);
    await this.passwordLocator.fill(password);
    await this.signInButtonLocator.click();
  }

  async expectAuthenticated(landing) {
    const landingUrl = LANDING_URLS[landing];
    if (!landingUrl) {
      throw new Error(`Unsupported authenticated landing "${landing}". Use products or admin.`);
    }
    await expect(this.page).toHaveURL(landingUrl, { timeout: 15000 });
    await expect(this.logOutButton).toBeVisible();
    await expect(this.lockedUserErrorMessage).toBeHidden();
    await expect(this.loginError).toBeHidden();
  }

  async expectLockedOut() {
    await expect(this.lockedUserErrorMessage).toBeVisible();
    await expect(this.logOutButton).toBeHidden();
    await expect(this.page).not.toHaveURL(AUTHENTICATED_URL);
  }

  async expectRejected() {
    await expect(this.loginError).toBeVisible();
    await expect(this.lockedUserErrorMessage).toBeHidden();
    await expect(this.logOutButton).toBeHidden();
    await expect(this.page).not.toHaveURL(AUTHENTICATED_URL);
  }
}

module.exports = { LoginPage };
