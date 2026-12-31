const { expect, expectApiError, test } = require("../../fixtures/apiTest");

test.describe("Product search API", { tag: ["@api", "@regression"] }, () => {
  test("combined filters return exactly the matching products", async ({ anonymousApi, contract }) => {
    const all = (await (await anonymousApi.listProducts({ limit: 100 })).json()).data;
    const expected = all.filter(
      (product) =>
        product.category === "electronics" &&
        product.price >= 1000 &&
        product.price <= 5000 &&
        product.stock > 0,
    );
    expect(expected.length).toBeGreaterThan(0);

    const response = await anonymousApi.listProducts({
      category: "electronics",
      minPrice: 1000,
      maxPrice: 5000,
      inStock: true,
      limit: 100,
    });
    expect(response.status()).toBe(200);
    await contract.check(response, "GET /api/products");
    expect((await response.json()).data).toEqual(expected);
  });

  test("search ignores case and returns an empty page without a match", async ({ anonymousApi }) => {
    const found = await (await anonymousApi.listProducts({ search: "MOUSE" })).json();
    expect(found.data.map((product) => product.name)).toEqual(["Wireless Mouse"]);
    const none = await (await anonymousApi.listProducts({ search: "no-such-product" })).json();
    expect(none).toMatchObject({ data: [], total: 0 });
  });

  test("paging returns every product exactly once", async ({ anonymousApi }) => {
    const expected = (await (await anonymousApi.listProducts({ limit: 100 })).json()).data;
    const seen = [];
    let totalPages = 1;
    for (let page = 1; page <= totalPages; page += 1) {
      const response = await anonymousApi.listProducts({ page, limit: 7 });
      const body = await response.json();
      expect(response.headers()["x-total-count"]).toBe(String(expected.length));
      expect(body.total).toBe(expected.length);
      totalPages = body.totalPages;
      seen.push(...body.data);
    }
    expect(totalPages).toBe(Math.ceil(expected.length / 7));
    expect(seen.map((product) => product.id)).toEqual(expected.map((product) => product.id));
  });

  for (const field of ["price", "rating"]) {
    test(`sorts by ${field} in both directions`, async ({ anonymousApi }) => {
      const values = async (sort) =>
        (await (await anonymousApi.listProducts({ sort, limit: 100 })).json()).data.map(
          (product) => product[field],
        );
      const ascending = await values(field);
      expect(ascending).toEqual([...ascending].sort((a, b) => a - b));
      expect(await values(`-${field}`)).toEqual([...ascending].reverse());
    });
  }

  const invalidQueries = [
    { field: "page", value: "0" },
    { field: "page", value: "1.5" },
    { field: "limit", value: "0" },
    { field: "limit", value: "101" },
    { field: "minPrice", value: "cheap" },
    { field: "category", value: "toys" },
    { field: "sort", value: "stock" },
    { field: "inStock", value: "yes" },
  ];
  for (const { field, value } of invalidQueries) {
    test(`rejects ${field}=${value}`, async ({ anonymousApi, contract }) => {
      const response = await anonymousApi.listProducts({ [field]: value });
      const error = await expectApiError(response, 400, "INVALID_QUERY");
      await contract.check(response, "GET /api/products");
      expect(error.details.map((detail) => detail.field)).toEqual([field]);
    });
  }
});
