const { randomBytes } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const mysql = require("mysql2/promise");

const SCHEMA_FILE = path.resolve(__dirname, "../../services/order-service/schema.sql");

const SEED = {
  customers: [
    { id: 1, name: "Ravi Kumar", email: "ravi@example.com" },
    { id: 2, name: "Meera Iyer", email: "meera@example.com" },
  ],
  products: [
    { id: 1, sku: "MOUSE-1", name: "Wireless Mouse", price_cents: 79900, stock: 10 },
    { id: 2, sku: "HUB-1", name: "USB-C Hub", price_cents: 129950, stock: 3 },
    { id: 3, sku: "KEYB-1", name: "Mechanical Keyboard", price_cents: 349900, stock: 0 },
  ],
};

function isDatabaseConfigured() {
  return Boolean(process.env.DB_HOST);
}

function connectionOptions() {
  return {
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    decimalNumbers: true,
  };
}

// Creates a database with a random name and drops only that one, so an existing database on
// the same server is never read or changed.
async function createTestDatabase() {
  const name = `qa_framework_test_${randomBytes(6).toString("hex")}`;
  const admin = await mysql.createConnection({ ...connectionOptions(), multipleStatements: true });
  let pool;
  try {
    await admin.query(`CREATE DATABASE \`${name}\``);
    await admin.query(`USE \`${name}\``);
    await admin.query(fs.readFileSync(SCHEMA_FILE, "utf8"));
    pool = mysql.createPool({ ...connectionOptions(), database: name, connectionLimit: 10 });
  } catch (error) {
    await admin.query(`DROP DATABASE IF EXISTS \`${name}\``).catch(() => {});
    await admin.end();
    throw error;
  }

  return {
    pool,
    async query(sql, params) {
      const [rows] = await pool.query(sql, params);
      return rows;
    },
    async reset() {
      for (const table of ["order_items", "orders", "products", "customers"]) {
        await pool.query(`DELETE FROM ${table}`);
      }
      for (const [table, rows] of Object.entries(SEED)) {
        for (const row of rows) {
          await pool.query(`INSERT INTO ${table} SET ?`, [row]);
        }
      }
    },
    async drop() {
      await pool.end();
      await admin.query(`DROP DATABASE \`${name}\``);
      await admin.end();
    },
  };
}

module.exports = { SEED, createTestDatabase, isDatabaseConfigured };
