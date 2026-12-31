const { describeDatabase, expect, test } = require("../../fixtures/dbTest");
const { ORDER_TOTAL_MISMATCHES, STOCK_ACCOUNTED_FOR } = require("../../utils/db/integrityQueries");

describeDatabase("Database integrity", () => {
  // These statements bypass the API, so the schema itself has to refuse them.
  const violations = [
    { name: "zero price", sql: "UPDATE products SET price_cents = 0 WHERE id = 1", code: "ER_CHECK_CONSTRAINT_VIOLATED" },
    { name: "negative stock", sql: "UPDATE products SET stock = -1 WHERE id = 1", code: "ER_CHECK_CONSTRAINT_VIOLATED" },
    { name: "duplicate email", sql: "UPDATE customers SET email = 'ravi@example.com' WHERE id = 2", code: "ER_DUP_ENTRY" },
    { name: "order without a customer", sql: "INSERT INTO orders (customer_id, total_cents) VALUES (999, 1)", code: "ER_NO_REFERENCED_ROW_2" },
  ];
  for (const { name, sql, code } of violations) {
    test(`the schema refuses: ${name}`, async ({ db }) => {
      await expect(db.query(sql)).rejects.toMatchObject({ code });
    });
  }

  test("the integrity queries detect corrupted data", async ({ db, request }) => {
    const response = await request.post("/orders", {
      data: { customerId: 1, items: [{ productId: 1, quantity: 2 }] },
    });
    const { id, totalCents } = await response.json();
    const healthyStock = await db.query(STOCK_ACCOUNTED_FOR);

    // Corrupt the data inside a transaction, confirm it is noticed, then undo it.
    const connection = await db.pool.getConnection();
    try {
      await connection.beginTransaction();
      await connection.query("UPDATE orders SET total_cents = total_cents + 1 WHERE id = ?", [id]);
      await connection.query("UPDATE products SET stock = stock + 1 WHERE id = 1");
      const [mismatches] = await connection.query(ORDER_TOTAL_MISMATCHES);
      expect(mismatches).toEqual([{ id, storedTotal: totalCents + 1, itemsTotal: totalCents }]);
      const [stock] = await connection.query(STOCK_ACCOUNTED_FOR);
      expect(stock).not.toEqual(healthyStock);
    } finally {
      await connection.rollback();
      connection.release();
    }

    expect(await db.query(ORDER_TOTAL_MISMATCHES)).toEqual([]);
    expect(await db.query(STOCK_ACCOUNTED_FOR)).toEqual(healthyStock);
  });
});
