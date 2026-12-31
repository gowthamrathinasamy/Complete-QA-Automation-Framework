const { ACCOUNTS, expect, expectApiError, test } = require("../../fixtures/apiTest");
const { ShopApiClient } = require("../../utils/api/shopApiClient");

const { username, password } = ACCOUNTS.customer;

test.describe("Authentication API", { tag: ["@api", "@regression"] }, () => {
  test("login returns a token that identifies the user", { tag: "@smoke" }, async ({
    anonymousApi,
    contract,
    request,
  }) => {
    const login = await anonymousApi.login(username, password);
    expect(login.status()).toBe(200);
    await contract.check(login, "POST /api/auth/login");

    const { token, user } = await login.json();
    const me = await new ShopApiClient(request, token).me();
    expect(me.status()).toBe(200);
    await contract.check(me, "GET /api/auth/me");
    expect(await me.json()).toEqual(user);
    expect(user).toMatchObject({ username, role: "customer" });
  });

  const rejectedLogins = [
    { name: "wrong password", body: { username, password: "wrong" }, status: 401, code: "INVALID_CREDENTIALS" },
    { name: "unknown user", body: { username: "nobody", password }, status: 401, code: "INVALID_CREDENTIALS" },
    { name: "missing password", body: { username }, status: 400, code: "VALIDATION_FAILED" },
    { name: "empty username", body: { username: "", password }, status: 400, code: "VALIDATION_FAILED" },
    { name: "numeric password", body: { username, password: 12345 }, status: 400, code: "VALIDATION_FAILED" },
  ];
  for (const { name, body, status, code } of rejectedLogins) {
    test(`login is rejected: ${name}`, async ({ contract, request }) => {
      const response = await request.post("/api/auth/login", { data: body });
      await expectApiError(response, status, code);
      await contract.check(response, "POST /api/auth/login");
    });
  }

  test("malformed JSON is rejected", async ({ request }) => {
    const response = await request.post("/api/auth/login", {
      headers: { "content-type": "application/json" },
      data: Buffer.from('{"username":'),
    });
    await expectApiError(response, 400, "INVALID_JSON");
  });

  test("a body that is not JSON is rejected", async ({ request }) => {
    const response = await request.post("/api/auth/login", { form: { username, password } });
    await expectApiError(response, 415, "UNSUPPORTED_MEDIA_TYPE");
  });

  test("a protected endpoint needs a valid token", async ({ anonymousApi, request }) => {
    await expectApiError(await anonymousApi.me(), 401, "UNAUTHORIZED");
    await expectApiError(await new ShopApiClient(request, "not-a-token").me(), 401, "INVALID_TOKEN");
  });

  test("logout invalidates the token", async ({ contract, customerApi }) => {
    const logout = await customerApi.logout();
    expect(logout.status()).toBe(204);
    await contract.check(logout, "POST /api/auth/logout");
    await expectApiError(await customerApi.me(), 401, "INVALID_TOKEN");
  });

  test("a token stops working when it expires", async ({ anonymousApi, practiceApi, request }) => {
    const { token, expiresIn } = await (await anonymousApi.login(username, password)).json();
    const api = new ShopApiClient(request, token);

    practiceApi.advanceClock(expiresIn - 30);
    expect((await api.me()).status()).toBe(200);
    practiceApi.advanceClock(31);
    await expectApiError(await api.me(), 401, "TOKEN_EXPIRED");
  });

  test("five failed logins lock the user until Retry-After passes", async ({
    anonymousApi,
    practiceApi,
  }) => {
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      await expectApiError(await anonymousApi.login(username, "wrong"), 401, "INVALID_CREDENTIALS");
    }
    const locked = await anonymousApi.login(username, password);
    await expectApiError(locked, 429, "TOO_MANY_ATTEMPTS");
    const retryAfter = Number(locked.headers()["retry-after"]);
    expect(retryAfter).toBeGreaterThan(0);
    expect(retryAfter).toBeLessThanOrEqual(60);

    practiceApi.advanceClock(retryAfter);
    expect((await anonymousApi.login(username, password)).status()).toBe(200);
  });
});
