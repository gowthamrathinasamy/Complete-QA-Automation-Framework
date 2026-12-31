const { expect, expectApiError, test } = require("../../fixtures/apiTest");

const MOUSE = 1;
const HUB = 3;
const SOLD_OUT_KEYBOARD = 2;

async function stockOf(api, id) {
  return (await (await api.getProduct(id)).json()).stock;
}

test.describe("Order API", { tag: ["@api", "@regression"] }, () => {
  test("placing an order takes stock and cancelling returns it", { tag: "@smoke" }, async ({
    contract,
    customerApi,
  }) => {
    const mouse = await (await customerApi.getProduct(MOUSE)).json();
    const hub = await (await customerApi.getProduct(HUB)).json();

    const placed = await customerApi.placeOrder([
      { productId: MOUSE, quantity: 2 },
      { productId: HUB, quantity: 3 },
    ]);
    expect(placed.status()).toBe(201);
    await contract.check(placed, "POST /api/orders");
    const order = await placed.json();
    expect(order.status).toBe("PLACED");
    expect(order.items.map((item) => item.lineTotal)).toEqual([mouse.price * 2, hub.price * 3]);
    expect(order.total).toBe(mouse.price * 2 + hub.price * 3);
    expect(await stockOf(customerApi, MOUSE)).toBe(mouse.stock - 2);
    expect(await stockOf(customerApi, HUB)).toBe(hub.stock - 3);

    const saved = await customerApi.getOrder(order.id);
    await contract.check(saved, "GET /api/orders/{id}");
    expect(await saved.json()).toEqual(order);

    const cancelled = await customerApi.cancelOrder(order.id);
    expect(cancelled.status()).toBe(200);
    await contract.check(cancelled, "POST /api/orders/{id}/cancel");
    expect((await cancelled.json()).status).toBe("CANCELLED");
    expect(await stockOf(customerApi, MOUSE)).toBe(mouse.stock);
    expect(await stockOf(customerApi, HUB)).toBe(hub.stock);

    await expectApiError(await customerApi.cancelOrder(order.id), 409, "INVALID_STATE");
    expect(await stockOf(customerApi, MOUSE)).toBe(mouse.stock);
  });

  test("an order that exceeds stock changes nothing", async ({ contract, customerApi }) => {
    const mouseStock = await stockOf(customerApi, MOUSE);
    const response = await customerApi.placeOrder([
      { productId: MOUSE, quantity: 1 },
      { productId: SOLD_OUT_KEYBOARD, quantity: 1 },
    ]);
    await expectApiError(response, 409, "OUT_OF_STOCK");
    await contract.check(response, "POST /api/orders");
    expect(await stockOf(customerApi, MOUSE)).toBe(mouseStock);
  });

  test("repeating an order with one Idempotency-Key places it once", async ({ customerApi }) => {
    const stock = await stockOf(customerApi, MOUSE);
    const items = [{ productId: MOUSE, quantity: 1 }];
    const options = { headers: { "Idempotency-Key": "order-retry-0001" } };

    const first = await customerApi.placeOrder(items, options);
    const retry = await customerApi.placeOrder(items, options);
    expect(first.status()).toBe(201);
    expect(retry.status()).toBe(201);
    expect(retry.headers()["idempotent-replayed"]).toBe("true");
    expect(await retry.json()).toEqual(await first.json());
    expect(await stockOf(customerApi, MOUSE)).toBe(stock - 1);
  });

  test("quantity is accepted from 1 to 10", async ({ customerApi }) => {
    for (const quantity of [1, 10]) {
      const response = await customerApi.placeOrder([{ productId: MOUSE, quantity }]);
      expect(response.status(), `quantity ${quantity}`).toBe(201);
    }
  });

  const invalidOrders = [
    { name: "no items", items: [], field: "items" },
    { name: "quantity 0", items: [{ productId: MOUSE, quantity: 0 }], field: "items[0].quantity" },
    { name: "quantity 11", items: [{ productId: MOUSE, quantity: 11 }], field: "items[0].quantity" },
    { name: "fractional quantity", items: [{ productId: MOUSE, quantity: 1.5 }], field: "items[0].quantity" },
    { name: "unknown product", items: [{ productId: 9999, quantity: 1 }], field: "items[0].productId" },
  ];
  for (const { name, items, field } of invalidOrders) {
    test(`an order is rejected: ${name}`, async ({ contract, customerApi }) => {
      const response = await customerApi.placeOrder(items);
      const error = await expectApiError(response, 422, "VALIDATION_FAILED");
      await contract.check(response, "POST /api/orders");
      expect(error.details.map((detail) => detail.field)).toEqual([field]);
    });
  }

  test("orders need a login", async ({ anonymousApi }) => {
    await expectApiError(await anonymousApi.listOrders(), 401, "UNAUTHORIZED");
    await expectApiError(
      await anonymousApi.placeOrder([{ productId: MOUSE, quantity: 1 }]),
      401,
      "UNAUTHORIZED",
    );
  });

  test("a customer cannot read or cancel another customer's order", async ({
    contract,
    customerApi,
    otherCustomerApi,
  }) => {
    const placed = await otherCustomerApi.placeOrder([{ productId: MOUSE, quantity: 1 }]);
    const { id } = await placed.json();

    const read = await customerApi.getOrder(id);
    await expectApiError(read, 403, "FORBIDDEN");
    await contract.check(read, "GET /api/orders/{id}");
    await expectApiError(await customerApi.cancelOrder(id), 403, "FORBIDDEN");
    expect((await (await otherCustomerApi.getOrder(id)).json()).status).toBe("PLACED");
  });

  test("customers list their own orders and an admin lists all", async ({
    adminApi,
    contract,
    customerApi,
    otherCustomerApi,
  }) => {
    const orderIds = async (api) => {
      const response = await api.listOrders();
      expect(response.status()).toBe(200);
      await contract.check(response, "GET /api/orders");
      return (await response.json()).data.map((order) => order.id);
    };
    const own = await orderIds(customerApi);
    const other = await orderIds(otherCustomerApi);
    expect(own.length).toBeGreaterThan(0);
    expect(other.length).toBeGreaterThan(0);
    expect(own.filter((id) => other.includes(id))).toEqual([]);
    expect((await orderIds(adminApi)).sort()).toEqual([...own, ...other].sort());
  });

  test("orders can be filtered by status", async ({ adminApi }) => {
    const shipped = (await (await adminApi.listOrders({ status: "SHIPPED" })).json()).data;
    expect(shipped.length).toBeGreaterThan(0);
    expect(shipped.every((order) => order.status === "SHIPPED")).toBe(true);
    await expectApiError(await adminApi.listOrders({ status: "LOST" }), 400, "INVALID_QUERY");
  });
});
