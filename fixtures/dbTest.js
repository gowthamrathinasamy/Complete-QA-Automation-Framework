const { test: base, expect } = require("@playwright/test");
const { startOrderService } = require("../services/order-service/startOrderService");
const { SEED, createTestDatabase, isDatabaseConfigured } = require("../utils/db/testDatabase");

const NO_DATABASE = "Database tests need MySQL. Set DB_HOST (and DB_PORT, DB_USER, DB_PASSWORD) to run them.";

const test = base.extend({
  workerDatabase: [
    async ({}, use) => {
      const database = await createTestDatabase();
      await use(database);
      await database.drop();
    },
    { scope: "worker" },
  ],
  // Every test starts from the same seed rows.
  db: async ({ workerDatabase }, use) => {
    await workerDatabase.reset();
    await use(workerDatabase);
  },
  // The request fixture talks to an order service that uses the same database.
  baseURL: async ({ db }, use) => {
    const service = await startOrderService(db.pool);
    await use(service.url);
    await service.stop();
  },
});

// Declares a suite that is skipped, with the reason in the report, when no database is set.
function describeDatabase(title, body) {
  test.describe(title, { tag: ["@db", "@regression"] }, () => {
    test.skip(!isDatabaseConfigured(), NO_DATABASE);
    body();
  });
}

module.exports = { SEED, describeDatabase, expect, test };
