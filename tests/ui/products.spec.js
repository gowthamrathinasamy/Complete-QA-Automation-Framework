const { customerTest: test, expect } = require("../../fixtures/test");

const priceSorts = [
  { label: "Price (low to high)", compare: (a, b) => a - b },
  { label: "Price (high to low)", compare: (a, b) => b - a },
];

test.describe("Product catalogue", { tag: ["@ui", "@regression"] }, () => {
  test.beforeEach(async ({ productsPage }) => {
    await productsPage.goto();
  });

  for (const term of ["lamp", "LAMP"]) {
    test(`search for "${term}" shows only the matching product`, async ({ productsPage }) => {
      await productsPage.search(term);
      await expect(productsPage.productNames).toHaveText(["Lumen Desk Lamp"]);
      await expect(productsPage.productCount).toHaveText(/^Showing 1 of \d+ products$/);
    });
  }

  test("search without a match shows the empty state", async ({ productsPage }) => {
    await productsPage.search("no-such-product");
    await expect(productsPage.noResults).toContainText("no-such-product");
    await expect(productsPage.productCards).toHaveCount(0);
    await expect(productsPage.productCount).toHaveText(/^Showing 0 of \d+ products$/);
  });

  test("category filter shows only that category", async ({ productsPage }) => {
    const total = await productsPage.productCards.count();
    await productsPage.filterByCategory("Electronics");
    await expect(productsPage.productCards).not.toHaveCount(total);

    const shown = await productsPage.productCards.count();
    expect(shown).toBeGreaterThan(0);
    await expect(productsPage.productCards.filter({ hasText: /electronics/i })).toHaveCount(shown);
    await expect(productsPage.productCount).toHaveText(`Showing ${shown} of ${total} products`);
  });

  for (const { label, compare } of priceSorts) {
    test(`sorting by ${label} orders every price`, async ({ productsPage }) => {
      const expected = (await productsPage.pricesInCents()).sort(compare);
      await productsPage.sortBy(label);
      await expect.poll(() => productsPage.pricesInCents()).toEqual(expected);
    });
  }
});
