const { expect, expectApiError, test } = require("../../fixtures/apiTest");

const newProduct = {
  sku: "EL-900",
  name: "Smart Watch",
  category: "electronics",
  price: 4999.5,
  stock: 10,
  rating: 4.2,
};

test.describe("Product CRUD API", { tag: ["@api", "@regression"] }, () => {
  test("admin creates, reads, replaces, updates and deletes a product", { tag: "@smoke" }, async ({
    adminApi,
    anonymousApi,
    contract,
  }) => {
    const created = await adminApi.createProduct(newProduct);
    expect(created.status()).toBe(201);
    await contract.check(created, "POST /api/products");
    const product = await created.json();
    expect(product).toMatchObject(newProduct);
    expect(created.headers().location).toBe(`/api/products/${product.id}`);

    const read = await anonymousApi.getProduct(product.id);
    expect(read.status()).toBe(200);
    await contract.check(read, "GET /api/products/{id}");
    expect(await read.json()).toEqual(product);

    // PUT replaces the whole product, so optional fields that are left out return to 0.
    const replacement = { sku: "EL-901", name: "Smart Watch 2", category: "electronics", price: 5999 };
    const replaced = await adminApi.replaceProduct(product.id, replacement);
    expect(replaced.status()).toBe(200);
    await contract.check(replaced, "PUT /api/products/{id}");
    expect(await replaced.json()).toMatchObject({ ...replacement, id: product.id, stock: 0, rating: 0 });

    // PATCH changes only the fields that are sent.
    const patched = await adminApi.updateProduct(product.id, { stock: 7 });
    expect(patched.status()).toBe(200);
    await contract.check(patched, "PATCH /api/products/{id}");
    expect(await patched.json()).toMatchObject({ ...replacement, id: product.id, stock: 7 });

    const deleted = await adminApi.deleteProduct(product.id);
    expect(deleted.status()).toBe(204);
    await contract.check(deleted, "DELETE /api/products/{id}");
    await expectApiError(await anonymousApi.getProduct(product.id), 404, "PRODUCT_NOT_FOUND");
  });

  const writes = [
    { name: "create", operation: "POST /api/products", send: (api) => api.createProduct(newProduct) },
    { name: "replace", operation: "PUT /api/products/{id}", send: (api) => api.replaceProduct(1, newProduct) },
    { name: "update", operation: "PATCH /api/products/{id}", send: (api) => api.updateProduct(1, { price: 1 }) },
    { name: "delete", operation: "DELETE /api/products/{id}", send: (api) => api.deleteProduct(1) },
  ];
  for (const { name, operation, send } of writes) {
    test(`only an admin can ${name} a product`, async ({ anonymousApi, contract, customerApi }) => {
      const before = await (await anonymousApi.listProducts({ limit: 100 })).json();

      const anonymous = await send(anonymousApi);
      await expectApiError(anonymous, 401, "UNAUTHORIZED");
      await contract.check(anonymous, operation);
      const customer = await send(customerApi);
      await expectApiError(customer, 403, "FORBIDDEN");
      await contract.check(customer, operation);

      expect(await (await anonymousApi.listProducts({ limit: 100 })).json()).toEqual(before);
    });
  }

  const invalidFields = [
    { field: "price", value: 0 },
    { field: "price", value: -1 },
    { field: "price", value: 1000000.01 },
    { field: "price", value: 10.999 },
    { field: "price", value: "100" },
    { field: "stock", value: -1 },
    { field: "stock", value: 1.5 },
    { field: "rating", value: 5.1 },
    { field: "name", value: "A" },
    { field: "name", value: "A".repeat(101) },
    { field: "sku", value: "bad-sku" },
    { field: "category", value: "toys" },
    { field: "discount", value: 10 },
  ];
  for (const { field, value } of invalidFields) {
    const shown = String(value).length > 20 ? `${String(value).length} characters` : JSON.stringify(value);
    test(`create rejects ${field} = ${shown}`, async ({ adminApi, contract }) => {
      const response = await adminApi.createProduct({ ...newProduct, [field]: value });
      const error = await expectApiError(response, 422, "VALIDATION_FAILED");
      await contract.check(response, "POST /api/products");
      expect(error.details.map((detail) => detail.field)).toEqual([field]);
    });
  }

  const boundaryValues = [
    { field: "price", value: 0.01 },
    { field: "price", value: 1000000 },
    { field: "stock", value: 0 },
    { field: "rating", value: 0 },
    { field: "rating", value: 5 },
    { field: "name", value: "AB" },
    { field: "name", value: "A".repeat(100) },
  ];
  test("create accepts values on each boundary", async ({ adminApi }) => {
    for (const [index, { field, value }] of boundaryValues.entries()) {
      const response = await adminApi.createProduct({ ...newProduct, sku: `EL-${910 + index}`, [field]: value });
      expect(response.status(), `${field} = ${value}`).toBe(201);
      expect((await response.json())[field]).toBe(value);
    }
  });

  test("every invalid field is reported at once", async ({ adminApi }) => {
    const response = await adminApi.createProduct({});
    const error = await expectApiError(response, 422, "VALIDATION_FAILED");
    expect(error.details.map((detail) => detail.field).sort()).toEqual(["category", "name", "price", "sku"]);
  });

  test("a duplicate SKU is rejected", async ({ adminApi, contract }) => {
    const response = await adminApi.createProduct({ ...newProduct, sku: "EL-101" });
    await expectApiError(response, 409, "DUPLICATE_SKU");
    await contract.check(response, "POST /api/products");
  });

  test("changing or deleting an unknown product returns 404", async ({ adminApi }) => {
    await expectApiError(await adminApi.replaceProduct(9999, newProduct), 404, "PRODUCT_NOT_FOUND");
    await expectApiError(await adminApi.updateProduct(9999, { stock: 1 }), 404, "PRODUCT_NOT_FOUND");
    await expectApiError(await adminApi.deleteProduct(9999), 404, "PRODUCT_NOT_FOUND");
  });

  test("a stale ETag cannot overwrite a newer change", async ({ adminApi, anonymousApi, contract }) => {
    const { etag } = (await anonymousApi.getProduct(1)).headers();
    const ifMatch = { headers: { "If-Match": etag } };
    expect((await adminApi.updateProduct(1, { stock: 5 }, ifMatch)).status()).toBe(200);

    const stale = await adminApi.updateProduct(1, { stock: 99 }, ifMatch);
    await expectApiError(stale, 412, "PRECONDITION_FAILED");
    await contract.check(stale, "PATCH /api/products/{id}");
    expect((await (await anonymousApi.getProduct(1)).json()).stock).toBe(5);
  });

  test("an unchanged product is not sent again", async ({ anonymousApi, contract }) => {
    const { etag } = (await anonymousApi.getProduct(1)).headers();
    const cached = await anonymousApi.getProduct(1, { headers: { "If-None-Match": etag } });
    expect(cached.status()).toBe(304);
    await contract.check(cached, "GET /api/products/{id}");
  });
});
