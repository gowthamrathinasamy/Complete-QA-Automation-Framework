const { expect, expectApiError, test } = require("../../fixtures/apiTest");

test.describe("API resilience", { tag: ["@api", "@regression"] }, () => {
  test("a slow response hits the client timeout and the API recovers", async ({ request }) => {
    await expect(
      request.get("/api/health", { headers: { "X-Delay": "5000" }, timeout: 500 }),
    ).rejects.toThrow(/timeout/i);
    expect((await request.get("/api/health")).status()).toBe(200);
  });

  // The server is local, so this catches gross slowdowns only. It is not a load test.
  test("the full product list responds within one second", async ({ anonymousApi }) => {
    const started = performance.now();
    const response = await anonymousApi.listProducts({ limit: 100 });
    const elapsed = performance.now() - started;
    expect(response.status()).toBe(200);
    expect(elapsed).toBeLessThan(1000);
  });

  test("an unknown path returns 404 and a wrong method returns 405", async ({ request }) => {
    await expectApiError(await request.get("/api/unknown"), 404, "NOT_FOUND");
    const response = await request.delete("/api/products");
    await expectApiError(response, 405, "METHOD_NOT_ALLOWED");
    expect(response.headers().allow).toBe("GET, POST");
  });
});
