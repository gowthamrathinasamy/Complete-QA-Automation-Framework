# API and database testing

## API tests

The API specs run against `services/practice-api/practiceqa-api.mjs`, a small shop API by PracticeQAAutomation, included unmodified (version 1.0.1) under the MIT licence in its header. It needs no separate start, internet access, or browser.

`fixtures/apiTest.js` gives every test its own API instance on a free loopback port, so tests can change data in parallel. It provides:

- `anonymousApi`, `customerApi`, `otherCustomerApi`, and `adminApi`: clients from `utils/api/shopApiClient.js`, already signed in where needed. Each method returns the raw response.
- `contract.check(response, "GET /api/products/{id}")`: fails if the status is not documented for that operation or the body does not match its schema.
- `practiceApi.advanceClock(seconds)`: moves the server clock, so token expiry and login lockout are tested without waiting.

```bash
npm run test:api
```

The API has a mode with 8 seeded bugs. Use it to confirm that the tests detect real defects; this run is expected to fail:

```bash
API_BUGGY=true npm run test:api
```

### What is covered

| Spec in `tests/api/` | Coverage |
| --- | --- |
| `auth.spec.js` | Login, rejected logins, logout, token expiry, lockout after five failures |
| `products.spec.js` | Create, read, replace, update, delete, roles, invalid fields, boundaries, duplicate SKU, stale ETag, caching |
| `product-search.spec.js` | Combined filters, search, paging, sorting, invalid queries |
| `orders.spec.js` | Order and cancel with stock checks, out of stock, safe retries, ownership, status filter |
| `users.spec.js` | Admin-only list without passwords |
| `access-control.spec.js` | Every non-public operation needs a login; SQL, XSS, and validation payloads |
| `resilience.spec.js` | Client timeout, response time guard, unknown path, wrong method |

`tests/ui/cart.spec.js` also compares the totals on screen with the demo shop's pricing API.

### Seeded bugs

| Bug | Caught by |
| --- | --- |
| Wrong status when creating a product | Product CRUD, boundary values |
| Invalid prices accepted | Create rejects price 0 and -1 |
| Paging repeats an item | Paging returns every product exactly once |
| User list leaks passwords | Admin user list, through the schema check |
| Another customer's order is readable | Cross-customer order access |
| Wrong order total | Placing and cancelling an order |
| Expired tokens still work | Token expiry |
| Descending sort ignored | Sorting by price and rating |

## Database tests

`services/order-service/` is a small product and order API that stores its data in MySQL. The tests in `tests/db/` call it and then query the database directly. They cover stored values, updates and deletes, joins, rollback of a failed order, simultaneous orders for limited stock, schema constraints, and integrity queries that are themselves checked against deliberately corrupted data.

The `database` job in GitHub Actions runs them against a MySQL 8.4 container. Elsewhere they are skipped, with the reason in the report, unless `DB_HOST` is set:

```bash
DB_HOST=127.0.0.1 DB_USER=root DB_PASSWORD=your-password npm run test:db
```

The account must be allowed to create databases. Each worker creates its own database with a random name and drops only that one, so existing databases on the server are not touched. If a run is killed, a database named `qa_framework_test_...` can be left behind.
