const http = require("node:http");

// A small MySQL-backed product and order API. It exists so the database tests can compare what
// an API reports with what is actually stored. It has no login and listens on loopback only.

class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const isPositiveInt = (value) => Number.isInteger(value) && value > 0;
const isText = (value, max) =>
  typeof value === "string" && value.trim() !== "" && value.length <= max;

const PRODUCT_RULES = {
  sku: (value) => isText(value, 20),
  name: (value) => isText(value, 100),
  priceCents: (value) => isPositiveInt(value) && value <= 100000000,
  stock: (value) => Number.isInteger(value) && value >= 0 && value <= 1000000,
};
const PRODUCT_COLUMNS = { sku: "sku", name: "name", priceCents: "price_cents", stock: "stock" };

function validateProduct(input, { partial }) {
  const fields = Object.keys(input);
  const missing = partial ? [] : Object.keys(PRODUCT_RULES).filter((field) => !(field in input));
  const invalid = fields.filter((field) => !Object.hasOwn(PRODUCT_RULES, field) || !PRODUCT_RULES[field](input[field]));
  if (fields.length === 0 || missing.length > 0 || invalid.length > 0) {
    throw new HttpError(422, "VALIDATION_FAILED", `Invalid or missing: ${[...missing, ...invalid].join(", ") || "all fields"}.`);
  }
}

function validateOrder({ customerId, items }) {
  const validItems =
    Array.isArray(items) &&
    items.length > 0 &&
    items.every((item) => isPositiveInt(item?.productId) && isPositiveInt(item?.quantity) && item.quantity <= 100);
  const unique = validItems && new Set(items.map((item) => item.productId)).size === items.length;
  if (!isPositiveInt(customerId) || !unique) {
    throw new HttpError(422, "VALIDATION_FAILED", "An order needs a customerId and a list of distinct products with quantities from 1 to 100.");
  }
}

async function inTransaction(pool, work) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await work(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function getProduct(pool, id) {
  const [[product]] = await pool.query(
    "SELECT id, sku, name, price_cents AS priceCents, stock FROM products WHERE id = ?",
    [id],
  );
  if (!product) {
    throw new HttpError(404, "PRODUCT_NOT_FOUND", `No product with id ${id}.`);
  }
  return product;
}

async function createProduct(pool, input) {
  validateProduct(input, { partial: false });
  const [result] = await pool.query(
    "INSERT INTO products (sku, name, price_cents, stock) VALUES (?, ?, ?, ?)",
    [input.sku, input.name, input.priceCents, input.stock],
  );
  return getProduct(pool, result.insertId);
}

async function updateProduct(pool, id, input) {
  validateProduct(input, { partial: true });
  await getProduct(pool, id);
  const fields = Object.keys(input);
  const assignments = fields.map((field) => `${PRODUCT_COLUMNS[field]} = ?`).join(", ");
  await pool.query(`UPDATE products SET ${assignments} WHERE id = ?`, [
    ...fields.map((field) => input[field]),
    id,
  ]);
  return getProduct(pool, id);
}

async function deleteProduct(pool, id) {
  const [result] = await pool.query("DELETE FROM products WHERE id = ?", [id]);
  if (result.affectedRows === 0) {
    throw new HttpError(404, "PRODUCT_NOT_FOUND", `No product with id ${id}.`);
  }
}

async function getOrder(pool, id) {
  const [rows] = await pool.query(
    `SELECT o.id, o.customer_id AS customerId, o.status, o.total_cents AS totalCents,
            i.product_id AS productId, i.quantity, i.unit_price_cents AS unitPriceCents
       FROM orders o
       JOIN order_items i ON i.order_id = o.id
      WHERE o.id = ?
      ORDER BY i.product_id`,
    [id],
  );
  if (rows.length === 0) {
    throw new HttpError(404, "ORDER_NOT_FOUND", `No order with id ${id}.`);
  }
  const { customerId, status, totalCents } = rows[0];
  return {
    id: rows[0].id,
    customerId,
    status,
    totalCents,
    items: rows.map(({ productId, quantity, unitPriceCents }) => ({ productId, quantity, unitPriceCents })),
  };
}

async function placeOrder(pool, input) {
  validateOrder(input);
  // Rows are always locked in product order so concurrent orders cannot deadlock each other.
  const items = [...input.items].sort((a, b) => a.productId - b.productId);

  const orderId = await inTransaction(pool, async (connection) => {
    const [order] = await connection.query(
      "INSERT INTO orders (customer_id, total_cents) VALUES (?, 0)",
      [input.customerId],
    );
    for (const { productId, quantity } of items) {
      const [taken] = await connection.query(
        "UPDATE products SET stock = stock - ? WHERE id = ? AND stock >= ?",
        [quantity, productId, quantity],
      );
      if (taken.affectedRows === 0) {
        await getProduct(connection, productId);
        throw new HttpError(409, "OUT_OF_STOCK", `Not enough stock of product ${productId}.`);
      }
      await connection.query(
        `INSERT INTO order_items (order_id, product_id, quantity, unit_price_cents)
         SELECT ?, id, ?, price_cents FROM products WHERE id = ?`,
        [order.insertId, quantity, productId],
      );
    }
    await connection.query(
      `UPDATE orders
          SET total_cents = (SELECT SUM(quantity * unit_price_cents) FROM order_items WHERE order_id = ?)
        WHERE id = ?`,
      [order.insertId, order.insertId],
    );
    return order.insertId;
  });
  return getOrder(pool, orderId);
}

async function cancelOrder(pool, id) {
  await inTransaction(pool, async (connection) => {
    const [cancelled] = await connection.query(
      "UPDATE orders SET status = 'CANCELLED' WHERE id = ? AND status = 'PLACED'",
      [id],
    );
    if (cancelled.affectedRows === 0) {
      await getOrder(connection, id);
      throw new HttpError(409, "INVALID_STATE", "Only a placed order can be cancelled.");
    }
    await connection.query(
      `UPDATE products p
         JOIN order_items i ON i.product_id = p.id
          SET p.stock = p.stock + i.quantity
        WHERE i.order_id = ?`,
      [id],
    );
  });
  return getOrder(pool, id);
}

const ROUTES = [
  ["POST", /^\/products$/, async (pool, id, body) => [201, await createProduct(pool, body)]],
  ["GET", /^\/products\/(\d+)$/, async (pool, id) => [200, await getProduct(pool, id)]],
  ["PATCH", /^\/products\/(\d+)$/, async (pool, id, body) => [200, await updateProduct(pool, id, body)]],
  ["DELETE", /^\/products\/(\d+)$/, async (pool, id) => [204, await deleteProduct(pool, id)]],
  ["POST", /^\/orders$/, async (pool, id, body) => [201, await placeOrder(pool, body)]],
  ["GET", /^\/orders\/(\d+)$/, async (pool, id) => [200, await getOrder(pool, id)]],
  ["POST", /^\/orders\/(\d+)\/cancel$/, async (pool, id) => [200, await cancelOrder(pool, id)]],
];

const DATABASE_ERRORS = {
  ER_DUP_ENTRY: [409, "DUPLICATE", "A record with this unique value already exists."],
  ER_ROW_IS_REFERENCED_2: [409, "IN_USE", "The product is part of an order."],
  ER_NO_REFERENCED_ROW_2: [422, "UNKNOWN_CUSTOMER", "The customer does not exist."],
};

async function readBody(request) {
  const chunks = [];
  for await (const chunk of request) {
    chunks.push(chunk);
  }
  if (chunks.length === 0) {
    return {};
  }
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError(400, "INVALID_JSON", "The request body is not valid JSON.");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new HttpError(422, "VALIDATION_FAILED", "The request body must be a JSON object.");
  }
  return body;
}

async function handle(pool, request) {
  try {
    const { pathname } = new URL(request.url, "http://127.0.0.1");
    const body = await readBody(request);
    for (const [method, pattern, run] of ROUTES) {
      const match = pattern.exec(pathname);
      if (match && method === request.method) {
        return await run(pool, Number(match[1]), body);
      }
    }
    throw new HttpError(404, "NOT_FOUND", `No endpoint ${request.method} ${pathname}.`);
  } catch (error) {
    if (error instanceof HttpError) {
      return [error.status, { error: { code: error.code, message: error.message } }];
    }
    const [status, code, message] = DATABASE_ERRORS[error.code] || [500, "INTERNAL_ERROR", "Unexpected error."];
    if (status === 500) {
      console.error("Order service error:", error);
    }
    return [status, { error: { code, message } }];
  }
}

async function startOrderService(pool) {
  const server = http.createServer(async (request, response) => {
    const [status, body] = await handle(pool, request);
    response.writeHead(status, body ? { "content-type": "application/json" } : {});
    response.end(body ? JSON.stringify(body) : undefined);
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    async stop() {
      const closed = new Promise((resolve) => server.close(resolve));
      server.closeAllConnections();
      await closed;
    },
  };
}

module.exports = { startOrderService };
