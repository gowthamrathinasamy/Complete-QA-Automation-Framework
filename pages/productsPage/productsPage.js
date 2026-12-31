const { expect } = require("@playwright/test");
const { toCents } = require("../../utils/money");

class ProductsPage {
  constructor(page) {
    this.page = page;
    this.productCards = page.getByTestId("product-card");
    this.productNames = page.getByTestId("product-name");
    this.productPrices = page.getByTestId("product-price");
    this.productCount = page.getByTestId("product-count");
    this.searchInput = page.getByTestId("search-input");
    this.categoryFilter = page.getByTestId("category-filter");
    this.sortSelect = page.getByTestId("sort-select");
    this.noResults = page.getByTestId("no-results");
    this.cartLink = page.getByTestId("cart-link");
    this.cartBadge = page.getByTestId("cart-badge");
    this.logOutButton = page.getByRole("button", { name: "Log out" });
  }

  async goto() {
    await this.page.goto("/shop/products");
    await expect(this.productCards.first()).toBeVisible();
  }

  card(name) {
    return this.productCards.filter({
      has: this.page.getByTestId("product-name").getByText(name, { exact: true }),
    });
  }

  async search(text) {
    await this.searchInput.fill(text);
  }

  async filterByCategory(category) {
    await this.categoryFilter.selectOption({ label: category });
  }

  async sortBy(label) {
    await this.sortSelect.selectOption({ label });
  }

  async pricesInCents() {
    return (await this.productPrices.allInnerTexts()).map(toCents);
  }

  async priceInCents(name) {
    return toCents(await this.card(name).getByTestId("product-price").innerText());
  }

  async addToCart(name) {
    await this.card(name).getByRole("button", { name: "Add to cart" }).click();
  }

  async openCart() {
    await this.cartLink.click();
    await expect(this.page).toHaveURL(/\/shop\/cart(?:[/?#]|$)/);
  }

  async logOut() {
    await this.logOutButton.click();
  }
}

module.exports = { ProductsPage };
