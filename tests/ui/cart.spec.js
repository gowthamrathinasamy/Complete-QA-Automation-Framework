const { customerTest: test, expect } = require("../../fixtures/test");

const PRODUCT = "Aurora Wireless Headphones";
const PRODUCT_ID = "p1";
const TAX_RATE = 0.08;

function expectConsistentTotals(totals) {
  expect(totals.tax).toBe(Math.round((totals.subtotal - totals.discount) * TAX_RATE));
  expect(totals.total).toBe(totals.subtotal - totals.discount + totals.shipping + totals.tax);
}

test.describe("Shopping cart", { tag: ["@ui", "@regression"] }, () => {
  let unitPrice;

  test.beforeEach(async ({ productsPage, cartPage }) => {
    await productsPage.goto();
    unitPrice = await productsPage.priceInCents(PRODUCT);
    await productsPage.addToCart(PRODUCT);
    await expect(productsPage.cartBadge).toHaveText("1");
    await productsPage.openCart();
    await expect(cartPage.items).toHaveCount(1);
  });

  test("added product keeps its catalogue price", { tag: "@smoke" }, async ({ cartPage }) => {
    await expect(cartPage.quantity(PRODUCT)).toHaveText("1");
    expect(await cartPage.lineTotalInCents(PRODUCT)).toBe(unitPrice);

    const totals = await cartPage.totalsInCents();
    expect(totals.subtotal).toBe(unitPrice);
    expectConsistentTotals(totals);
  });

  test("changing quantity updates the badge and totals", async ({ cartPage, productsPage }) => {
    await cartPage.increaseQuantity(PRODUCT);
    await expect(cartPage.quantity(PRODUCT)).toHaveText("2");
    await expect(productsPage.cartBadge).toHaveText("2");
    await expect.poll(() => cartPage.lineTotalInCents(PRODUCT)).toBe(unitPrice * 2);

    const totals = await cartPage.totalsInCents();
    expect(totals.subtotal).toBe(unitPrice * 2);
    expectConsistentTotals(totals);
  });

  test("SAVE10 takes 10% off before tax", async ({ cartPage }) => {
    await cartPage.applyCoupon("SAVE10");
    await expect(cartPage.couponMessage).toContainText("SAVE10 applied");
    await expect(cartPage.discount).toBeVisible();

    const totals = await cartPage.totalsInCents();
    expect(totals.subtotal).toBe(unitPrice);
    expect(totals.discount).toBe(Math.round(unitPrice * 0.1));
    expectConsistentTotals(totals);
  });

  test("cart totals match the pricing API", { tag: "@api" }, async ({ cartPage, request }) => {
    await cartPage.increaseQuantity(PRODUCT);
    await expect(cartPage.quantity(PRODUCT)).toHaveText("2");
    await cartPage.applyCoupon("SAVE10");
    await expect(cartPage.discount).toBeVisible();

    const response = await request.post("/api/shop/quote", {
      data: { items: [{ id: PRODUCT_ID, qty: 2 }], coupon: "SAVE10" },
    });
    expect(response.status()).toBe(200);
    const quote = await response.json();
    const quoted = Object.fromEntries(
      ["subtotal", "discount", "shipping", "tax", "total"].map((key) => [key, Math.round(quote[key] * 100)]),
    );
    expect(await cartPage.totalsInCents()).toEqual(quoted);
  });

  test("unknown coupon is rejected and totals stay the same", async ({ cartPage }) => {
    const before = await cartPage.totalsInCents();
    await cartPage.applyCoupon("NOTREAL");
    await expect(cartPage.couponMessage).toContainText("is not a valid coupon");
    await expect(cartPage.discount).toHaveCount(0);
    expect(await cartPage.totalsInCents()).toEqual(before);
  });

  test("removing the last item empties the cart", async ({ cartPage, productsPage }) => {
    await cartPage.remove(PRODUCT);
    await expect(cartPage.emptyCart).toBeVisible();
    await expect(cartPage.items).toHaveCount(0);
    await expect(productsPage.cartBadge).toHaveCount(0);
  });
});
