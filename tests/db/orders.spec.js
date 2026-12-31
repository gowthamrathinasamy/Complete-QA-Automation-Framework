const { SEED, describeDatabase, expect, test } = require("../../fixtures/dbTest");
const {
  CUSTOMER_SPEND,
  ORDER_TOTAL_MISMATCHES,
  STOCK_ACCOUNTED_FOR,
} = require("../../utils/db/integrityQueries");

const [mouse, hub, keyboard] = SEED.products;

async function expectHealthyDatabase(db) {
  expect(await db.query(ORDER_TOTAL_MISMATCHES)).toEqual([]);
  expect(await db.query(STOCK_ACCOUNTED_FOR)).toEqual(
    SEED.products.map(({ id, stock }) => ({ id, units: stock })),
  );
}

async function stockOf(db, product) {
  const [row] = await db.query("SELECT stock FROM products WHERE id = ?", [product.id]);
  return row.stock;
}

function placeOrder(request, items, customerId = 1) {
  return request.post("/orders", { data: { customerId, items } });
}

describeDatabase("Orders: API and database", () => {
  test("a placed order matches its stored rows", { tag: "@smoke" }, async ({ db, request }) => {
    const response = await placeOrder(request, [
      { productId: mouse.id, quantity: 2 },
      { productId: hub.id, quantity: 1 },
    ]);
    expect(response.status()).toBe(201);
    const order = await response.json();
    expect(order.totalCents).toBe(mouse.price_cents * 2 + hub.price_cents);

    const rows = await db.query(
      `SELECT c.email, o.status, o.total_cents, p.sku, i.quantity, i.unit_price_cents
         FROM orders o
         JOIN customers c ON c.id = o.customer_id
         JOIN order_items i ON i.order_id = o.id
         JOIN products p ON p.id = i.product_id
        WHERE o.id = ?
        ORDER BY p.id`,
      [order.id],
    );
    const stored = { email: "ravi@example.com", status: "PLACED", total_cents: order.totalCents };
    expect(rows).toEqual([
      { ...stored, sku: mouse.sku, quantity: 2, unit_price_cents: mouse.price_cents },
      { ...stored, sku: hub.sku, quantity: 1, unit_price_cents: hub.price_cents },
    ]);
    expect(await stockOf(db, mouse)).toBe(mouse.stock - 2);
    await expectHealthyDatabase(db);
  });

  test("a failed order is rolled back completely", async ({ db, request }) => {
    // The mouse line succeeds first; the sold-out keyboard then fails inside the transaction.
    const response = await placeOrder(request, [
      { productId: mouse.id, quantity: 1 },
      { productId: keyboard.id, quantity: 1 },
    ]);
    expect(response.status()).toBe(409);
    expect((await response.json()).error.code).toBe("OUT_OF_STOCK");

    expect(await db.query("SELECT * FROM orders")).toEqual([]);
    expect(await db.query("SELECT * FROM order_items")).toEqual([]);
    expect(await stockOf(db, mouse)).toBe(mouse.stock);
  });

  test("an order for an unknown customer stores nothing", async ({ db, request }) => {
    const response = await placeOrder(request, [{ productId: mouse.id, quantity: 1 }], 999);
    expect(response.status()).toBe(422);
    expect((await response.json()).error.code).toBe("UNKNOWN_CUSTOMER");
    expect(await db.query("SELECT * FROM orders")).toEqual([]);
    expect(await stockOf(db, mouse)).toBe(mouse.stock);
  });

  test("simultaneous orders never sell more than the stock", async ({ db, request }) => {
    const attempts = hub.stock + 3;
    const responses = await Promise.all(
      Array.from({ length: attempts }, () => placeOrder(request, [{ productId: hub.id, quantity: 1 }])),
    );
    const statuses = responses.map((response) => response.status());
    expect(statuses.filter((status) => status === 201)).toHaveLength(hub.stock);
    expect(statuses.filter((status) => status === 409)).toHaveLength(attempts - hub.stock);
    expect(await stockOf(db, hub)).toBe(0);
    await expectHealthyDatabase(db);
  });

  test("cancelling returns the stock once and keeps the order", async ({ db, request }) => {
    const { id } = await (await placeOrder(request, [{ productId: mouse.id, quantity: 4 }])).json();
    expect(await stockOf(db, mouse)).toBe(mouse.stock - 4);

    expect((await request.post(`/orders/${id}/cancel`)).status()).toBe(200);
    expect((await request.post(`/orders/${id}/cancel`)).status()).toBe(409);
    expect(await db.query("SELECT status FROM orders WHERE id = ?", [id])).toEqual([{ status: "CANCELLED" }]);
    expect(await stockOf(db, mouse)).toBe(mouse.stock);
    await expectHealthyDatabase(db);
  });

  test("a later price change does not alter an existing order", async ({ db, request }) => {
    const placed = await (await placeOrder(request, [{ productId: mouse.id, quantity: 1 }])).json();
    expect((await request.patch(`/products/${mouse.id}`, { data: { priceCents: 1 } })).status()).toBe(200);
    expect(await (await request.get(`/orders/${placed.id}`)).json()).toEqual(placed);
    expect(await db.query(ORDER_TOTAL_MISMATCHES)).toEqual([]);
  });

  test("customer spend counts placed orders and includes customers without any", async ({ db, request }) => {
    const kept = await (await placeOrder(request, [{ productId: mouse.id, quantity: 1 }])).json();
    const cancelled = await (await placeOrder(request, [{ productId: hub.id, quantity: 1 }])).json();
    expect((await request.post(`/orders/${cancelled.id}/cancel`)).status()).toBe(200);

    expect(await db.query(CUSTOMER_SPEND)).toEqual([
      { id: 1, name: "Ravi Kumar", orders: 1, spentCents: kept.totalCents },
      { id: 2, name: "Meera Iyer", orders: 0, spentCents: 0 },
    ]);
  });
});
