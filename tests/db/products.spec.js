const { describeDatabase, expect, test } = require("../../fixtures/dbTest");
const { getPayloads } = require("../../utils/security/securityRunner");

const newProduct = { sku: "LAMP-1", name: "Desk Lamp", priceCents: 149900, stock: 5 };

describeDatabase("Products: API and database", () => {
  test("a product created through the API is stored exactly", async ({ db, request }) => {
    const response = await request.post("/products", { data: newProduct });
    expect(response.status()).toBe(201);
    const { id } = await response.json();

    expect(await db.query("SELECT * FROM products WHERE id = ?", [id])).toEqual([
      { id, sku: "LAMP-1", name: "Desk Lamp", price_cents: 149900, stock: 5 },
    ]);
  });

  test("SQL injection text is stored as plain data", { tag: "@security" }, async ({ db, request }) => {
    const before = await db.query("SELECT * FROM products ORDER BY id");
    const names = [...getPayloads("sql"), "x', 1, 1); DELETE FROM products; -- "];
    for (const [index, name] of names.entries()) {
      const response = await request.post("/products", { data: { ...newProduct, sku: `SQL-${index}`, name } });
      expect(response.status()).toBe(201);
      expect((await response.json()).name).toBe(name);
    }
    const after = await db.query("SELECT * FROM products ORDER BY id");
    expect(after.slice(0, before.length)).toEqual(before);
    expect(after.slice(before.length).map((row) => row.name)).toEqual(names);
  });

  test("the API returns a change made directly in the database", async ({ db, request }) => {
    await db.query("UPDATE products SET stock = 42 WHERE id = 1");
    const response = await request.get("/products/1");
    expect(response.status()).toBe(200);
    expect((await response.json()).stock).toBe(42);
  });

  test("an update changes only the field that was sent", async ({ db, request }) => {
    const [before] = await db.query("SELECT * FROM products WHERE id = 1");
    const response = await request.patch("/products/1", { data: { priceCents: 69900 } });
    expect(response.status()).toBe(200);
    expect(await db.query("SELECT * FROM products WHERE id = 1")).toEqual([
      { ...before, price_cents: 69900 },
    ]);
  });

  test("a deleted product leaves no row", async ({ db, request }) => {
    expect((await request.delete("/products/1")).status()).toBe(204);
    expect(await db.query("SELECT id FROM products WHERE id = 1")).toEqual([]);
    expect((await request.get("/products/1")).status()).toBe(404);
  });

  test("a product in an order cannot be deleted", async ({ db, request }) => {
    const order = await request.post("/orders", {
      data: { customerId: 1, items: [{ productId: 1, quantity: 1 }] },
    });
    expect(order.status()).toBe(201);

    const response = await request.delete("/products/1");
    expect(response.status()).toBe(409);
    expect((await response.json()).error.code).toBe("IN_USE");
    expect(await db.query("SELECT id FROM products WHERE id = 1")).toHaveLength(1);
  });

  const rejected = [
    { name: "duplicate SKU", data: { ...newProduct, sku: "MOUSE-1" }, status: 409 },
    { name: "zero price", data: { ...newProduct, priceCents: 0 }, status: 422 },
    { name: "negative stock", data: { ...newProduct, stock: -1 }, status: 422 },
    { name: "missing name", data: { sku: "LAMP-1", priceCents: 1, stock: 1 }, status: 422 },
  ];
  for (const { name, data, status } of rejected) {
    test(`a rejected product stores nothing: ${name}`, async ({ db, request }) => {
      const before = await db.query("SELECT * FROM products ORDER BY id");
      expect((await request.post("/products", { data })).status()).toBe(status);
      expect(await db.query("SELECT * FROM products ORDER BY id")).toEqual(before);
    });
  }
});
