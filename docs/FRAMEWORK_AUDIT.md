# Framework audit

Audit date: 31 Dec 2026. Phase 1 updated the same repository after the audit. No API, MySQL, AI, k6, or Allure work was added.

## Original findings

The repository was a Playwright 1.66.0 JavaScript project with one login spec, one login page object, an Excel reader, and a real security module. `package.json` set `"type": "commonjs"`, while `playwright.config.js`, `pages/loginPage/loginPage.js`, and `utils/excelReader.js` used `import` / `export`. Playwright's loader accepted that syntax. Node did not.

`npx playwright test --list` showed 92 tests: Chromium and WebKit each collected the login rows, the local XSS demo, and 40 live security probes. The live probes were collected because `.env` set `SECURITY_TESTS=true`.

The login method did not assert anything. `isVisible()` was not awaited, so the success branch always ran. The `else (...)` block was not a condition, and the locked-user check did not call the function. A failed login could pass.

Login data lived in gitignored `test-data/loginData/NovaShop_Users.xlsx`. A clean clone failed while loading `tests/ui/login.spec.js`. `.gitignore` ignored all of `/test-data`. `.env` was correctly ignored and held `URL`, `USERNAME`, `PASSWORD`, `SECURITY_TESTS`, and `SECURITY_ALLOWED_ORIGINS`. `USERNAME` and `PASSWORD` were unused.

The security package itself was implemented: allowlisting, manifest validation, SQL error signatures, an XSS canary, input probes, access-control checks, redaction, unit tests, and a loopback demo. `npm run test:security:unit` passed 10 tests. There was no Jenkinsfile, no API suite, no database client, no fixtures, and no AI or k6 code. Firefox was commented out. The HTML reporter and trace-on-first-retry were configured. Screenshots and video were not. `.DS_Store` and `pages/.DS_Store` were tracked. The README claimed registration, cart, checkout, API CRUD, SQL, Jenkins, and scheduled CI that were not in the source.

`pages/homePage/` was empty. The security runner still used `page.waitForTimeout`. XSS markup detection could match existing `onerror` or `onload` attributes in the whole document.

## Changes implemented

- Converted the config, login page, Excel reader, and new env helper to CommonJS.
- Login now fills the form and asserts the outcome. Success requires the products or admin URL, a visible Log out button, and no login or lockout error. Locked login requires `Sorry, this user has been locked out.` and no authenticated URL. Invalid login requires the login error and no authenticated URL.
- Added `test-data/loginData/NovaShop_Users.sample.xlsx` with public Nova Shop demo rows plus `invalid_user`. A missing workbook throws a path-specific error. `LOGIN_DATA_FILE` overrides the sample. The private workbook name stays gitignored.
- Added `.env.example`. `APP_URL` is preferred. `URL` remains a fallback. If both are unset, the public shop URL is used.
- `npx playwright test` and `npm test` ignore `tests/security/security.spec.js` unless the process is started with `SECURITY_LIVE_OPT_IN=true`. A `SECURITY_TESTS` value loaded from `.env` is removed for a normal run. `npm run test:security` and `npm run test:security:live` set that opt-in only after `loadSecurityConfig` accepts the allowlist and manifest.
- Stopped tracking `.DS_Store` and `pages/.DS_Store`, and ignored `.DS_Store` everywhere.
- Added `npm test` and `npm run test:ui`. Existing security scripts remain.

Origin checks, payload rules, and the non-destructive POST gate were not relaxed.

## Files

Created:

- `.env.example`
- `config/env.js`
- `docs/FRAMEWORK_AUDIT.md`
- `test-data/loginData/NovaShop_Users.sample.xlsx`

Modified:

- `.gitignore`
- `README.md`
- `package.json`
- `playwright.config.js`
- `pages/loginPage/loginPage.js`
- `utils/excelReader.js`
- `tests/ui/login.spec.js`
- `tests/security/security.spec.js` (skip message only)
- `scripts/runSecurityTests.cjs`

Removed from the Git index, not committed:

- `.DS_Store`
- `pages/.DS_Store`

Not committed in this phase. `.env` and `config/securityTargets.json` remain untracked.

## Commands and results

Security unit tests, `npm run test:security:unit`:

- 10 passed, 0 failed, 0 skipped
- duration 233 ms

Default list, `npx playwright test --list`, with the local `.env` still containing `SECURITY_TESTS=true`:

- 14 tests in 2 files
- `tests/security/security.spec.js` was not listed

`npm test` against `https://www.practiceqaautomation.com/shop`:

- 14 passed, 0 failed, in 16.2s
- Chromium and WebKit each passed `demo_user` success, `slow_user` success, `admin_user` success, `buggy_user` success, `locked_user` locked, `invalid_user` invalid, and the local XSS demo

`npm run test:security:demo`:

- 1 passed, 0 failed, in 1.4s
- Chromium only, loopback page

Missing workbook:

- `LOGIN_DATA_FILE=/tmp/missing-login-workbook.xlsx` threw `Login workbook not found at "/tmp/missing-login-workbook.xlsx"` and named the sample path and required columns

Live command fail-closed check:

- `SECURITY_ALLOWED_ORIGINS=` and a missing manifest path made `node scripts/runSecurityTests.cjs` throw `SECURITY_ALLOWED_ORIGINS is empty` and exit 1 before launching Playwright
- Live probes were not executed

An opt-in `--list` with `SECURITY_LIVE_OPT_IN=true` did show `tests/security/security.spec.js`. That was a list only.

## Remaining limitations after Phase 1

Recorded at the end of Phase 1. The Phase 2 section below supersedes items it closes.

- Firefox and mobile projects are still commented out.
- No screenshot or video capture. Trace is still only on the first retry, and local runs do not retry.
- `pages/homePage/` is still empty. There is no registration, cart, checkout, API, or database suite.
- Security scans still use `page.waitForTimeout`, and XSS markup detection is still whole-document.
- The local security manifest, if present, is still the caller's private file and was not changed.
- GitHub Actions still runs `npx playwright test` with no schedule and no browser matrix. It will now run the cloneable UI and demo suite, not live probes.

## Phase 2: Playwright framework

Completed 31 Dec 2026. No API, database, AI, or k6 work was added.

### Changes

- `fixtures/test.js`: `test` supplies the page objects. `customerTest` starts signed in through a worker-scoped login and in-memory `storageState`. Browser console errors, page errors, and failed requests are attached when a test fails, after `redactSecrets`.
- `pages/productsPage/productsPage.js` and `pages/cartPage/cartPage.js`: new page objects.
- `utils/money.js`: converts displayed prices to whole cents.
- `utils/excelReader.js`: added `getCustomer()`.
- `tests/ui/products.spec.js`, `tests/ui/cart.spec.js`, `tests/ui/session.spec.js`: new specs. `tests/ui/login.spec.js` uses the fixtures and Playwright tags.
- `playwright.config.js`: Firefox and mobile Chrome projects, list or GitHub reporter plus HTML and JUnit, explicit timeouts, and screenshot, video, and trace kept on failure.
- Firefox is excluded from the live security spec, so a live scan sends the same number of probes as before.
- `.github/workflows/playwright.yml`: also uploads `test-results/junit.xml`.
- `package.json`: added `test:smoke`, `test:regression`, `test:mobile`, and `report`. No dependency changed.

### Results

| Run | Result |
| --- | --- |
| First full run, working folder | 74 passed, 1 failed of 75 |
| WebKit catalogue specs repeated 6 times | 30 passed |
| Final full run, clean copy after `npm ci`, no `.env` | 79 passed, 0 failed (2.0m) |
| Security unit tests, clean copy | 10 passed, 0 failed |
| Default list with `SECURITY_TESTS=true` | 0 live security tests listed |
| Live command without an allowlist | Stopped with `SECURITY_ALLOWED_ORIGINS is empty` |

The clean copy held only the files Git tracks or would add. It reused browsers already installed on the machine.

The failure in the first run was on WebKit. A JavaScript file from the demo site failed with "The network connection was lost" and the product list never rendered. It did not recur.

### Defect detection check

The demo site documents five seeded defects for `buggy_user`. Running the catalogue and cart specs as that user on Chromium gave 4 failed and 7 passed. The failures match four seeded defects: case-sensitive search, ascending price sort, cart badge count, and tax after a coupon. The fifth, the order total, is in checkout and is not covered.

### Remaining limitations

- No checkout, order history, or store manager tests.
- UI tests depend on a public site. CI retries twice; local runs do not retry.
- `xlsx` 0.18.5 has a high-severity advisory (prototype pollution and ReDoS) with no fix on npm. The risk is in parsing untrusted workbooks; this project reads only its own test data.
- The updated GitHub Actions workflow has not been run.
- The security runner still uses `page.waitForTimeout`, and XSS markup detection is still whole-document.

## Phase 3: API automation

Completed 31 Dec 2026. No database, AI, or k6 work was added.

### Changes

- `services/practice-api/practiceqa-api.mjs`: third-party practice API, version 1.0.1, MIT, unmodified. SHA-256 `470d9b1eb4c531fcbf516230182de221c4e7cc46694375305f46fc1a44353be3`, matching the publisher's page. The source was read before use: it makes no outbound calls and writes no files.
- `services/practice-api/startPracticeApi.js`: starts a private instance on a free loopback port with an adjustable clock.
- `fixtures/apiTest.js`, `utils/api/shopApiClient.js`, `utils/api/openApiContract.js`: fixtures, client, and OpenAPI response validation.
- `tests/api/`: 67 tests for authentication, product CRUD, search and paging, orders, users, and resilience.
- `tests/ui/cart.spec.js`: one new test compares the cart totals with the demo shop's pricing API.
- `playwright.config.js`: new `api` project. API specs are excluded from the browser projects.
- `package.json`: added `test:api`, and `ajv` and `ajv-formats` as development dependencies.

### Results

| Run | Result |
| --- | --- |
| API suite | 67 passed, 0 failed (2.5s) |
| API suite with the 8 seeded bugs on | 11 failed, 56 passed, as intended |
| Full run, clean copy after `npm ci`, no `.env` | 150 passed, 0 failed (2.3m) |
| Security unit tests, clean copy | 10 passed, 0 failed |
| Default list with `SECURITY_TESTS=true` | 0 live security tests listed |
| Live security list with the opt-in and example manifest | 40 tests each on Chromium and WebKit, none on other projects |

### Seeded bugs and the tests that catch them

| Bug | Caught by |
| --- | --- |
| B1 wrong status on create | product CRUD, boundary values |
| B2 invalid prices accepted | create rejects price 0 and -1 |
| B3 paging repeats an item | paging returns every product exactly once |
| B4 user list leaks passwords | admin user list, through the schema check |
| B5 another customer's order is readable | cross-customer order access |
| B6 wrong order total | placing and cancelling an order |
| B7 expired tokens still work | token expiry |
| B8 descending sort ignored | sorting by price and rating |

### Remaining limitations

- The API is a practice service with in-memory data. It has no database, so Phase 4 needs its own store.
- The one-second response check is a coarse guard on a local server, not a performance test.
- The OpenAPI document comes from the same service it describes, so an incorrect change made to both would not be detected by the schema check alone.
- The `xlsx` advisory from Phase 2 is still open.

## Phase 4: MySQL integration

Completed 31 Dec 2026. The database tests run in GitHub Actions only, because the development machine has no MySQL. The first run, on commit `b31f746` with MySQL 8.4, finished with 21 passed and 0 failed.

### Changes

- `services/order-service/`: a MySQL-backed product and order API written for this project, with its schema. Orders are placed and cancelled in transactions.
- `utils/db/testDatabase.js`: creates a randomly named database per worker, seeds it before each test, and drops only that database.
- `utils/db/integrityQueries.js`: order totals, stock accounting, and customer spend.
- `fixtures/dbTest.js` and `tests/db/`: 21 tests.
- `playwright.config.js`: new `db` project. `.github/workflows/playwright.yml`: new `database` job with MySQL 8.4.
- `package.json`: added `test:db`, and `mysql2` as a development dependency. `.env.example`: added the `DB_` settings.

### Checked without MySQL

| Check | Result |
| --- | --- |
| No database configured | 21 skipped, with the reason |
| Database configured but unreachable | Test fails with `ECONNREFUSED`; it is not skipped |
| SQL statements read by a MySQL-dialect parser | 38 of 38 parsed |
| Invalid requests to the order service | Rejected with 400 or 422 before any database call |

### Remaining limitations

- The order service was written for these tests. It demonstrates API and database checks, but it is not a third-party system.
- There is no migration tool; the schema is created from one SQL file.

## Phase 5: security module

Completed 31 Dec 2026. No external site was scanned. Every check below ran on loopback.

### Defects found and fixed

Each was reproduced by a failing test before the fix.

| Defect | Fix |
| --- | --- |
| Redirects to origins outside the allowlist were followed, in all three desktop browsers | Every redirect hop is checked before the browser may follow it |
| WebSockets to origins outside the allowlist were opened | Blocked with `routeWebSocket` |
| Any `onload` or `onerror` on the page was reported as XSS | Only markup from this module's payloads counts |
| `SQLSTATE[...]`, `SQLITE_ERROR`, and unterminated-string errors were not recognised | Signatures corrected and extended |
| Links such as `/app/dashboard` were reported as leaked server paths | `/app` and `/home` now need a server-side file name |
| An empty `accessControl` list was accepted as a check | Rejected when the manifest is validated |

### Improvements

- Fixed waits were replaced with bounded waits on conditions.
- After a form is submitted, background API responses are inspected as well as the page.
- SQL error words, stack traces, and paths that were on the page before the probe need review instead of failing.
- New header and cookie check, several access-control roles per target, and an expired-session check.
- `utils/security/securityReporter.js` writes a summary of all findings.
- `tests/api/access-control.spec.js`: every operation in the OpenAPI document that is not on a public list must reject missing and invalid tokens. Login and search are probed with all payloads.
- `tests/db/products.spec.js`: SQL injection text must be stored as plain data. `tests/ui/session.spec.js`: a customer is refused on the store manager page.

### Results

| Run | Result |
| --- | --- |
| Security unit tests, clean copy | 18 passed, 0 failed |
| Final full run, clean copy, no `.env` | 214 passed, 1 flaky, 22 database tests skipped (4.5m) |
| Live command against the practice API on loopback | 30 passed; 28 PASS and 2 NEEDS REVIEW findings |
| Live command with an origin missing from the allowlist | Refused before any test ran |
| Default list with `SECURITY_TESTS=true` | 0 live security tests listed |
| API suite with the 8 seeded bugs on | 11 failed, 63 passed, as intended |
| New SQL injection test on MySQL, GitHub Actions on commit `da6b622` | Passed; the job finished with 22 passed, 0 failed |

Two earlier full runs failed: one with 1 failure and one with 3. All were UI tests on the public demo site. Traces showed script files cut off during download in one of them, and the login page never becoming usable in another. The cause of the other two was not established. In response, the shared login now has step timeouts, and browser tests get one local retry that is reported as flaky.

### Remaining limitations

- Blind and time-based SQL injection are not detected.
- A `GET` redirect chain is checked and then requested again by the browser. A server that answers differently the second time could still redirect elsewhere.
- WebSocket blocking applies to pages. Service workers are blocked entirely.

## Phase 6: AI quality engineering

Completed 31 Dec 2026. No external AI provider was called.

### Changes

- `services/support-bot/`: RAG chatbot written for this project, with a mock model and an adapter for OpenAI-compatible providers. No dependency was added.
- `utils/ai/evaluators.js`: faithfulness, similarity, and latency measures. `utils/ai/aiReporter.js` writes the evaluation report.
- `test-data/ai/`: 13 golden questions, 9 attacks, and 24 labelled answers. The labels were written before the evaluator was first run.
- `tests/ai/`: answer quality, unanswerable questions, prompt injection (direct and hidden in a document), jailbreaks, personal data, memory, session isolation, latency, and the provider adapter.
- `scripts/runAiLiveTests.cjs`: the only way to call a real provider.

### Results

| Run | Result |
| --- | --- |
| AI suite with the mock model | 56 passed, 1 skipped (semantic similarity, needs a real model) |
| Models with seeded defects | Every one detected |
| Faithfulness check against 24 labelled answers | Precision 0.89, recall 0.67 |
| Final full run, clean copy, no `.env` | 269 passed, 2 flaky, 23 skipped (2.8m) |
| Live command without settings | Refused with a clear message |
| Live command against a stand-in provider on loopback | Requests were sent and scored. Its semantic scores were meaningless because its embeddings were not real |
| Normal run with provider settings present | 0 calls to the provider |

Both flaky tests were UI tests on the public demo site.

### Problems found while building it

- The word matching treated "take" and "takes", and "cancel" and "cancelled", as different words. Both were fixed. The evaluator figures did not change.
- For one question the mock gave a true sentence that did not answer it. Faithfulness was 1.0; only the required-facts check failed. Faithfulness alone is not enough.

### Remaining limitations

- No real model has been evaluated. The mock's scores are not evidence of model quality.
- The faithfulness check missed 4 of 12 false answers and wrongly flagged 1 of 12 true ones. The set is small, so these figures are rough.
- The live limits, including 0.7 for semantic similarity, are starting points that have not been calibrated against a real model.
- The output guard and the safety tests share the same detectors for secrets and personal data, so a pattern unknown to the detectors would be missed by both.
- The 9 attacks are examples, not full coverage.

## Phase 7: performance testing

Completed 31 Dec 2026. k6 is not installed on the development machine, so the tests run in GitHub Actions only. The first run, on commit `99a805e` with k6 2.4.0, passed: the slowed API was noticed, and the load profile met every limit. The stress profile has not been run.

### Changes

- `performance/`: one k6 script with smoke, load, and stress profiles, pass limits, and a report.
- `scripts/runPerformance.cjs`: starts the practice API on a free loopback port, runs k6, and stops the API. Its `slow-check` run delays every response and succeeds only if the response-time limits are exceeded.
- `.github/workflows/performance.yml`: a separate workflow with k6 2.4.0.
- `.github/workflows/playwright.yml`: the checkout, setup-node, and upload-artifact actions were updated from v4 to v7, because v4 targets a deprecated Node.js version.

### Checked without k6

| Check | Result |
| --- | --- |
| Configuration and report unit tests | 3 passed, 0 failed |
| Script logic against the practice API, with a stand-in for the k6 HTTP module | 43 requests, every check passed |
| Runner with a stand-in for the k6 program | Slow API noticed: succeeds. Slow API not noticed: fails. k6 missing: clear message |

### Remaining limitations

- The API and k6 share one machine, so the figures are only useful for comparing runs.
- The limits are initial values. They should be reviewed after several runs.

## Phase 8: documentation and presentation

Completed 31 Dec 2026.

### Changes

- `README.md` was rewritten as a short overview. The details moved to separate guides in `docs/`.
- `docs/IMPLEMENTATION_STATUS.md` lists what is done, what was never run, and what is not implemented.
- `docs/images/html-report.png` is a screenshot of the run below.
- The Playwright workflow also runs weekly and on demand. The performance workflow shows its main figures on the run page.
- `package.json` has a description, keywords, author, and the required Node.js version.

### Results

| Run | Result |
| --- | --- |
| Full run, clean copy after `npm ci`, no `.env` | 271 passed, 0 failed, 0 flaky, 23 skipped (2.1m) |
| Unit tests, clean copy | 21 passed, 0 failed |
| Relative links and npm commands in the documentation | All valid |
| Mermaid diagrams | Both rendered |

The 23 skipped tests are 22 that need MySQL, which run in GitHub Actions, and one that needs a real AI model.
