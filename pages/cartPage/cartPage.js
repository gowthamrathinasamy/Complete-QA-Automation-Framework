const { toCents } = require("../../utils/money");

class CartPage {
  constructor(page) {
    this.page = page;
    this.items = page.getByTestId("cart-item");
    this.emptyCart = page.getByTestId("empty-cart");
    this.couponInput = page.getByTestId("coupon-input");
    this.applyCouponButton = page.getByTestId("apply-coupon");
    this.couponMessage = page.getByTestId("coupon-message");
    this.subtotal = page.getByTestId("subtotal");
    this.discount = page.getByTestId("discount");
    this.shipping = page.getByTestId("shipping");
    this.tax = page.getByTestId("tax");
    this.total = page.getByTestId("total");
  }

  async goto() {
    await this.page.goto("/shop/cart");
  }

  item(name) {
    return this.items.filter({
      has: this.page.getByTestId("cart-item-name").getByText(name, { exact: true }),
    });
  }

  quantity(name) {
    return this.item(name).getByTestId("item-qty");
  }

  async increaseQuantity(name) {
    await this.item(name).getByTestId("increase-qty").click();
  }

  async remove(name) {
    await this.item(name).getByTestId("remove-item").click();
  }

  async applyCoupon(code) {
    await this.couponInput.fill(code);
    await this.applyCouponButton.click();
  }

  async lineTotalInCents(name) {
    return toCents(await this.item(name).getByTestId("line-total").innerText());
  }

  // The discount row exists only while a coupon is applied. It is returned as a positive amount.
  async totalsInCents() {
    const discounted = (await this.discount.count()) > 0;
    return {
      subtotal: toCents(await this.subtotal.innerText()),
      discount: discounted ? toCents(await this.discount.innerText()) : 0,
      shipping: toCents(await this.shipping.innerText()),
      tax: toCents(await this.tax.innerText()),
      total: toCents(await this.total.innerText()),
    };
  }
}

module.exports = { CartPage };
