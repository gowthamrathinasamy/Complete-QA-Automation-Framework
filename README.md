# Complete QA Automation Framework

Playwright and JavaScript framework for UI testing of a demo shop (login, catalogue, and cart), REST API testing against a bundled local service, evaluation of an AI support chatbot, and an opt-in security module. The project stays on CommonJS and Playwright 1.66.0.

A fresh clone can install dependencies and run the UI and local security demo without a private `.env`, workbook, or credentials. Live security probes stay off until you explicitly run them against an allowlisted origin.

## What is implemented

- UI login tests for the public Nova Shop demo, driven by a committed Excel workbook
- Assertions for a successful session, a locked account, and rejected credentials
- Catalogue tests for search, category filter, and price sorting
- Cart tests for quantity, tax, totals, valid and invalid coupons, and removal
- Session tests for the signed-out route guard and logout
- API tests for product CRUD, token authentication, roles, orders, search, and paging, with negative and boundary cases
- Response validation against the API's OpenAPI document with Ajv
- AI chatbot tests for answer quality, retrieval, hallucination, prompt injection, jailbreaks, personal data, memory, and latency
- k6 performance tests with smoke, load, and stress profiles, run separately from the regression tests
- MySQL tests that compare what an API reports with the stored rows, run in GitHub Actions
- A cart test that compares the totals on screen with the shop's pricing API
- Page Objects for login, products, and cart, supplied through shared fixtures
- Chromium, Firefox, WebKit, and mobile Chrome (Pixel 7 emulation) projects
- HTML and JUnit reports, with a screenshot, video, trace, and browser error log kept for each failure
- Security checks for SQL injection, XSS, input validation, access control, response headers, and cookies, with a summary report
- Local security tests with seeded vulnerable pages, and a separate opt-in live scan command
- GitHub Actions workflow on push and pull request, with one job for the main suite and one for MySQL

Jenkins and Allure are not in this repository.

## Setup

Node.js 22 or newer is required.

```bash
git clone https://github.com/gowthamrathinasamy/Complete-QA-Automation-Framework
cd Complete-QA-Automation-Framework
npm install
npx playwright install
```

Copy `.env.example` to `.env` only when you need to override the demo URL or point at a private workbook. `.env` is gitignored.

`APP_URL` defaults to `https://www.practiceqaautomation.com/shop` when neither `APP_URL` nor `URL` is set. `URL` is still accepted as a fallback.

## UI login data

The committed workbook is `test-data/loginData/NovaShop_Users.sample.xlsx`.

| Column | Meaning |
| --- | --- |
| username | Demo account name |
| password | Demo password |
| expected | `success`, `locked`, or `invalid` |
| landing | `products` or `admin` for a success row |

The sample uses the public Nova Shop accounts published by the practice site: `demo_user`, `slow_user`, `admin_user`, and `buggy_user` sign in, `locked_user` is rejected as locked, and `invalid_user` is rejected as a bad login. A success row must reach `/shop/products` or `/shop/admin` and show Log out. A locked or invalid login fails the test if that authenticated state appears.

Set `LOGIN_DATA_FILE` to use a private workbook instead. The old `test-data/loginData/NovaShop_Users.xlsx` path stays gitignored. A missing file throws an error that names the path and the required columns.

## Fixtures and authentication

Specs import from `fixtures/test.js` instead of `@playwright/test`:

- `test` starts signed out and provides `loginPage`, `productsPage`, and `cartPage`.
- `customerTest` starts signed in. Each worker logs in once through the UI, using the first workbook row with `expected` set to `success` and `landing` set to `products`. Every test then gets its own browser context from that saved state, so carts are not shared. The session stays in memory and is not written to disk by the fixture.

```js
const { customerTest: test, expect } = require("../../fixtures/test");

test("cart starts empty", async ({ cartPage }) => {
  await cartPage.goto();
  await expect(cartPage.emptyCart).toBeVisible();
});
```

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

## Database tests

`services/order-service/` is a small product and order API that stores its data in MySQL. The tests in `tests/db/` call it and then query the database directly. They cover stored values, updates and deletes, joins, rollback of a failed order, simultaneous orders for limited stock, schema constraints, and integrity queries that are themselves checked against deliberately corrupted data.

The `database` job in GitHub Actions runs them against a MySQL 8.4 container. Elsewhere they are skipped, with the reason in the report, unless `DB_HOST` is set:

```bash
DB_HOST=127.0.0.1 DB_USER=root DB_PASSWORD=your-password npm run test:db
```

The account must be allowed to create databases. Each worker creates its own database with a random name and drops only that one, so existing databases on the server are not touched. If a run is killed, a database named `qa_framework_test_...` can be left behind.

## AI tests

`services/support-bot/` is a small support chatbot with a complete RAG pipeline: BM25 search over a fictional knowledge base, prompt construction, chat memory, a time limit, and an output guard for secrets and personal data. The language model behind it is replaceable.

```bash
npm run test:ai
```

This uses a built-in mock model, needs no key, and sends nothing anywhere. The mock quotes the knowledge base, so its scores show that the pipeline and the evaluators work, **not** how good a real model is. To test the evaluators, the mock can also be made to invent facts, obey attackers, leak personal data, go off topic, forget, or hang, and each of these must be detected.

The hallucination check is lexical: it compares each statement with the closest source sentence by shared words, numbers, and negation. It does not understand meaning. Measured on the 24 labelled answers in `test-data/ai/calibration.json`:

| Measure | Result | Meaning |
| --- | --- | --- |
| Precision | 0.89 (8 of 9) | When it flags an answer, it is usually right |
| Recall | 0.67 (8 of 12) | It misses one false answer in three |

It misses a false detail inside an otherwise accurate sentence, such as "a 2-year warranty that covers theft". Use it as a first filter and have a person review important answers.

To test a real model from any OpenAI-compatible provider, set `AI_BASE_URL`, `AI_MODEL`, and usually `AI_API_KEY` in `.env`, then run:

```bash
npm run test:ai:live
```

This sends the test prompts to the provider and may cost money. `npm test` never calls a provider, even when these settings are present. Set `AI_EMBEDDING_MODEL` as well to measure semantic similarity. Results are written to `test-results/ai-evaluation.md`.

## Performance tests

`performance/` holds [k6](https://grafana.com/docs/k6/latest/) tests for the bundled practice API. Shoppers browse products, and customers place and cancel orders.

| Profile | Traffic | Limits |
| --- | --- | --- |
| `smoke` | One user per journey, 10 seconds | Under 1% failed requests, 95% of responses within 200 ms, 99% within 500 ms |
| `load` | About 170 requests per second for 1 minute | The same |
| `stress` | Rising to about 1,900 requests per second over 2 minutes | Under 5% failed requests, 95% of responses within 1 second |

They have their own GitHub Actions workflow, **Performance**, which runs on demand, weekly, and when the performance files change. Each run first slows the API down on purpose and confirms that the limits notice. With k6 installed they also run locally:

```bash
npm run test:perf -- load
```

The command starts the API itself, and the script refuses any address that is not on this computer. Because the API and k6 share one machine, the results show changes between runs; they do not predict how a deployed system would perform. Results are written to `performance-results/`.

k6 accepts only ES modules, so this folder is the one exception to CommonJS.

## Commands

```bash
npm test                      # all projects
npm run test:ui               # UI specs only
npm run test:ai               # chatbot specs with the mock model, runs offline
npm run test:ai:live          # chatbot specs with a real model, may cost money
npm run test:api              # API specs only, runs offline
npm run test:db               # MySQL specs, skipped unless DB_HOST is set
npm run test:perf -- load     # k6 load profile, needs k6
npm run test:perf:unit        # checks of the k6 configuration, no k6 needed
npm run test:smoke            # tests tagged @smoke
npm run test:regression       # tests tagged @regression
npm run test:mobile           # Pixel 7 emulation
npm run test:security:unit
npm run test:security:demo
npm run report                # open the last HTML report
npx playwright test --project=firefox
```

`npm test` runs the API and AI specs once, the MySQL specs if a database is configured, the UI specs on all four browser projects, and the local security demo on the three desktop browsers. It does not run live security probes, even if `.env` sets `SECURITY_TESTS`.

The UI tests need internet access because they run against a public demo site, so an outage or dropped connection there can fail a test. Browser tests are retried once locally and twice in CI, and a test that needed a retry is reported as flaky. The other tests are retried only in CI.

## Reports

The HTML report is written to `playwright-report/` and JUnit XML to `test-results/junit.xml`. GitHub Actions uploads both. Traces and videos of a failed login can contain the password that was typed, so do not share reports from runs that use a private workbook.

## Security module

Live scans are configuration-driven. They do not crawl the application. Targets come from `config/securityTargets.json`, which is gitignored. Start from the example:

```bash
cp config/securityTargets.example.json config/securityTargets.json
```

Set `SECURITY_ALLOWED_ORIGINS` to the exact authorized origin (scheme, host, and optional port; no credentials, query, or fragment). Then run:

```bash
npm run test:security:live
```

`npm run test:security` is the same command. Both fail before opening a browser when the allowlist is empty or the manifest is missing. The manifest rules are unchanged: exact origin allowlisting, no URL credentials, non-destructive POST only when explicitly approved, and no `DELETE`.

Optional checks for a target in the manifest:

- `"securityHeaders": true` reads one ordinary response and reports missing protective headers, disclosed versions, and weak cookies. Missing headers need review; a session cookie without `HttpOnly`, or without `Secure` on HTTPS, is a failure.
- `accessControl` can be one entry or a list with a different `role` for each. Give an entry with a `storageState` a `signedInSelector` too, so that an expired session is reported for review instead of passing as a correct denial.

During a scan the browser is kept on the allowlist: other requests and WebSockets are blocked, and redirects are checked hop by hop before they are followed. An approved form is submitted once per probe. A `GET` that redirects within the allowlist is requested twice, once to check the chain and once by the browser.

Findings are `PASS`, `FAIL`, or `NEEDS REVIEW`. A run with findings writes `test-results/security-summary.md` and `.json`. A `FAIL` finding in a passing test is a seeded example that the test expects to be detected.

The scan looks for visible signs such as database errors and executed markup. It does not detect blind SQL injection, and it does not replace a penetration test.

Checks that do not touch an external application:

```bash
npm run test:security:unit
npm run test:security:demo
```

The unit command uses Node's test runner. The demo command serves safe and deliberately vulnerable pages on loopback and confirms that the module reports each one correctly and never leaves the allowlist. `tests/api/access-control.spec.js` adds login and injection checks on the local API, and `tests/db/products.spec.js` sends SQL injection text to the MySQL-backed service.

Payloads live in `utils/security/payloads.js`. Classification lives in `utils/security/securityChecks.js` and is covered by `tests/security/securityChecks.unit.cjs`.

## Layout

```text
fixtures/            test.js for UI, apiTest.js for API, dbTest.js for MySQL, aiTest.js for AI
tests/ui/            login, session, products, cart
tests/api/           auth, products, product-search, orders, users, resilience
tests/ai/            answer quality, safety, conversation, evaluators, provider adapter
tests/db/            products, orders, integrity
performance/         k6 script, profiles, and report
services/practice-api/  bundled API and its launcher
services/order-service/ MySQL-backed API and its schema
services/support-bot/   RAG chatbot, mock model, and provider adapter
test-data/ai/        golden questions, attacks, and labelled answers
tests/security/
pages/               loginPage, productsPage, cartPage
utils/excelReader.js
utils/money.js
utils/api/           API client and OpenAPI contract check
utils/ai/            evaluators and evaluation report
utils/db/            test database lifecycle and integrity queries
utils/security/
config/env.js
config/securityTargets.example.json
test-data/loginData/NovaShop_Users.sample.xlsx
playwright.config.js
.github/workflows/playwright.yml
```

## Author

**Gowtham R**

QA Automation Engineer | Playwright (JavaScript) | Manual Testing | API Testing | SQL

LinkedIn: https://www.linkedin.com/in/gowtham-r-955041229
