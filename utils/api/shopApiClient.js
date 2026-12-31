// Thin wrapper over APIRequestContext. Every method returns the raw APIResponse, so tests can
// assert on failures as easily as on successes.
class ShopApiClient {
  constructor(request, token) {
    this.request = request;
    this.token = token;
  }

  send(method, path, { headers, ...options } = {}) {
    return this.request.fetch(path, {
      method,
      ...options,
      headers: {
        ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
        ...headers,
      },
    });
  }

  login(username, password) {
    return this.send("POST", "/api/auth/login", { data: { username, password } });
  }

  me() {
    return this.send("GET", "/api/auth/me");
  }

  logout() {
    return this.send("POST", "/api/auth/logout");
  }

  listProducts(params) {
    return this.send("GET", "/api/products", { params });
  }

  getProduct(id, options) {
    return this.send("GET", `/api/products/${id}`, options);
  }

  createProduct(data) {
    return this.send("POST", "/api/products", { data });
  }

  replaceProduct(id, data, options) {
    return this.send("PUT", `/api/products/${id}`, { data, ...options });
  }

  updateProduct(id, data, options) {
    return this.send("PATCH", `/api/products/${id}`, { data, ...options });
  }

  deleteProduct(id, options) {
    return this.send("DELETE", `/api/products/${id}`, options);
  }

  listOrders(params) {
    return this.send("GET", "/api/orders", { params });
  }

  getOrder(id) {
    return this.send("GET", `/api/orders/${id}`);
  }

  placeOrder(items, options) {
    return this.send("POST", "/api/orders", { data: { items }, ...options });
  }

  cancelOrder(id) {
    return this.send("POST", `/api/orders/${id}/cancel`);
  }

  listUsers() {
    return this.send("GET", "/api/users");
  }
}

module.exports = { ShopApiClient };
