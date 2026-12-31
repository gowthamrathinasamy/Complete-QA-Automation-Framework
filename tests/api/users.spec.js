const { expect, expectApiError, test } = require("../../fixtures/apiTest");

test.describe("User API", { tag: ["@api", "@regression"] }, () => {
  test("the admin user list exposes no passwords", async ({ adminApi, contract }) => {
    const response = await adminApi.listUsers();
    expect(response.status()).toBe(200);
    // The User schema allows no extra properties, so any leaked field fails this check.
    await contract.check(response, "GET /api/users");
    expect(await response.text()).not.toMatch(/password/i);
  });

  test("only an admin can list users", async ({ anonymousApi, customerApi }) => {
    await expectApiError(await anonymousApi.listUsers(), 401, "UNAUTHORIZED");
    await expectApiError(await customerApi.listUsers(), 403, "FORBIDDEN");
  });
});
