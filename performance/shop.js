import { check, fail } from "k6";
import http from "k6/http";
import { getOptions, requireLoopback } from "./profiles.js";
import { toMarkdown } from "./summary.js";

const BASE_URL = requireLoopback(__ENV.BASE_URL);
const PROFILE = __ENV.PROFILE || "smoke";
const RESULTS = __ENV.RESULTS_FILE || `performance-results/${PROFILE}`;

export const options = getOptions(PROFILE);

// Public practice accounts and well-stocked products of the local API.
const CUSTOMERS = [
  { username: "ravi", password: "Ravi@123" },
  { username: "meera", password: "Meera@123" },
];
const PRODUCT_IDS = [15, 16, 17, 24];

// The name keeps requests for different products under one label.
function settings(name, token) {
  const headers = { "Content-Type": "application/json" };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (__ENV.DELAY_MS) {
    headers["X-Delay"] = __ENV.DELAY_MS;
  }
  return { headers, tags: { name } };
}

export function setup() {
  http.post(`${BASE_URL}/api/reset`);
  const tokens = CUSTOMERS.map((customer) => {
    const response = http.post(`${BASE_URL}/api/auth/login`, JSON.stringify(customer), settings("login"));
    if (response.status !== 200) {
      fail(`Login failed with HTTP ${response.status}.`);
    }
    return response.json("token");
  });
  return { tokens };
}

export function browse() {
  const list = http.get(`${BASE_URL}/api/products?limit=20`, settings("list products"));
  check(list, { "list returns 20 products": (response) => response.status === 200 && response.json("data").length === 20 });

  const id = PRODUCT_IDS[__ITER % PRODUCT_IDS.length];
  const product = http.get(`${BASE_URL}/api/products/${id}`, settings("get product"));
  check(product, { "product is the one requested": (response) => response.status === 200 && response.json("id") === id });

  const search = http.get(`${BASE_URL}/api/products?search=mouse`, settings("search products"));
  check(search, { "search finds one product": (response) => response.status === 200 && response.json("total") === 1 });
}

// Every order is cancelled, so stock is returned and long runs do not sell out.
export function buy({ tokens }) {
  const token = tokens[__VU % tokens.length];
  const productId = PRODUCT_IDS[__ITER % PRODUCT_IDS.length];
  const body = JSON.stringify({ items: [{ productId, quantity: 1 }] });
  const order = http.post(`${BASE_URL}/api/orders`, body, settings("place order", token));
  const placed = check(order, {
    "order is placed": (response) => response.status === 201 && response.json("status") === "PLACED",
  });
  if (placed) {
    const cancelled = http.post(`${BASE_URL}/api/orders/${order.json("id")}/cancel`, null, settings("cancel order", token));
    check(cancelled, { "order is cancelled": (response) => response.status === 200 && response.json("status") === "CANCELLED" });
  }
}

export function handleSummary(data) {
  const report = toMarkdown(data, PROFILE);
  return {
    stdout: `\n${report}\n`,
    [`${RESULTS}.md`]: report,
    [`${RESULTS}.json`]: JSON.stringify(data, null, 2),
  };
}
