const { expect, expectApiError, test } = require("../../fixtures/apiTest");
const { getPayloads, runApiProbe } = require("../../utils/security/securityRunner");

// Operations that are meant to work without a login. Anything else must ask for one.
const PUBLIC_OPERATIONS = [
  "GET /api/health",
  "GET /api/products",
  "GET /api/products/{id}",
  "POST /api/auth/login",
  "POST /api/reset",
];

function listOperations(spec) {
  return Object.entries(spec.paths).flatMap(([path, methods]) =>
    Object.keys(methods).map((method) => `${method.toUpperCase()} ${path}`),
  );
}

test.describe("API security", { tag: ["@api", "@security", "@regression"] }, () => {
  test("every operation outside the public list rejects missing and invalid tokens", async ({
    contract,
    request,
  }) => {
    const operations = listOperations(contract.spec);
    expect(operations).toEqual(expect.arrayContaining(PUBLIC_OPERATIONS));
    const protectedOperations = operations.filter((operation) => !PUBLIC_OPERATIONS.includes(operation));
    expect(protectedOperations.length).toBeGreaterThan(0);

    for (const operation of protectedOperations) {
      const [method, path] = operation.split(" ");
      const url = path.replace("{id}", "1");
      await test.step(operation, async () => {
        await expectApiError(await request.fetch(url, { method }), 401, "UNAUTHORIZED");
        const headers = { Authorization: "Bearer not-a-token" };
        await expectApiError(await request.fetch(url, { method, headers }), 401, "INVALID_TOKEN");
      });
    }
  });

  const endpoints = [
    { name: "product search", path: "/api/products", method: "GET", queryParams: ["search"] },
    {
      name: "login",
      path: "/api/auth/login",
      method: "POST",
      body: { username: "ravi", password: "wrong" },
      bodyParams: ["username"],
    },
  ];
  for (const { name, path, ...endpoint } of endpoints) {
    for (const category of ["sql", "xss", "validation"]) {
      test(`${name} handles ${category} payloads safely`, async ({ practiceApi, request }, testInfo) => {
        for (const payload of getPayloads(category)) {
          const finding = await runApiProbe({
            request,
            target: { name: "Local practice API" },
            endpoint: { ...endpoint, name, url: `${practiceApi.url}${path}` },
            parameter: [...(endpoint.queryParams || []), ...(endpoint.bodyParams || [])][0],
            category,
            payload,
            testInfo,
          });
          expect(finding.result, JSON.stringify(finding)).toBe("PASS");
        }
      });
    }
  }
});
