# Architecture

## Overview

```mermaid
flowchart TB
  subgraph specs [Test specs]
    UI["tests/ui"]
    API["tests/api"]
    DB["tests/db"]
    AI["tests/ai"]
    SEC["tests/security"]
    PERF["performance"]
  end
  subgraph support [Shared layer]
    FIX["fixtures"]
    POM["pages: Page Objects"]
    CLIENT["utils/api: client and contract"]
    EVAL["utils/ai: evaluators"]
    SECU["utils/security: probes and detectors"]
  end
  subgraph targets [Systems under test]
    SHOP["Nova Shop, public demo"]
    PRACTICE["services/practice-api"]
    ORDER["services/order-service"]
    MYSQL[("MySQL")]
    BOT["services/support-bot"]
    LOCAL["Seeded pages on loopback"]
  end
  UI --> FIX
  API --> FIX
  DB --> FIX
  AI --> FIX
  FIX --> POM --> SHOP
  FIX --> CLIENT --> PRACTICE
  FIX --> ORDER --> MYSQL
  FIX --> BOT
  AI --> EVAL
  API --> SECU
  SEC --> SECU --> LOCAL
  PERF --> PRACTICE
```

## Design decisions

| Decision | Reason |
| --- | --- |
| Each test creates its own state | Tests run in parallel and in any order. API tests get a private server, database workers a private database, and UI tests a private browser context |
| One Playwright project per kind of test | API, AI, and database tests run once instead of once per browser |
| Login happens once per worker, in memory | Faster than logging in for every test, and no session file is left on disk |
| The API clock can be moved | Token expiry and lockout are tested in milliseconds without waiting |
| Every kind of check is run against something broken | A test that cannot fail proves nothing |
| Live security scans and paid AI calls need their own command | Neither can start by accident from a setting in `.env` |
| CommonJS throughout | It matches the original project. `performance/` is the exception, because k6 needs ES modules |

## Folders

```text
fixtures/                 test.js (UI), apiTest.js, dbTest.js, aiTest.js
pages/                    loginPage, productsPage, cartPage
tests/                    ui, api, db, ai, security, performance (unit)
performance/              k6 script, profiles, and report
services/practice-api/    bundled third-party API (MIT) and its launcher
services/order-service/   MySQL-backed API and its schema
services/support-bot/     RAG chatbot, mock model, and provider adapter
utils/                    Excel reader, prices, API, database, AI, and security helpers
test-data/                login workbook, AI questions, attacks, and labelled answers
config/                   application URL and security target example
scripts/                  opt-in commands for live scans, live AI tests, and k6
```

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

## Reports

The HTML report is written to `playwright-report/` and JUnit XML to `test-results/junit.xml`. GitHub Actions uploads both. Traces and videos of a failed login can contain the password that was typed, so do not share reports from runs that use a private workbook.
