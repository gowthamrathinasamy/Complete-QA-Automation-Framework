# Complete QA Automation Framework

Playwright and JavaScript framework for UI testing of a demo shop (login, catalogue, and cart) and an opt-in security module. The project stays on CommonJS and Playwright 1.66.0.

A fresh clone can install dependencies and run the UI and local security demo without a private `.env`, workbook, or credentials. Live security probes stay off until you explicitly run them against an allowlisted origin.

## What is implemented

- UI login tests for the public Nova Shop demo, driven by a committed Excel workbook
- Assertions for a successful session, a locked account, and rejected credentials
- Catalogue tests for search, category filter, and price sorting
- Cart tests for quantity, tax, totals, valid and invalid coupons, and removal
- Session tests for the signed-out route guard and logout
- Page Objects for login, products, and cart, supplied through shared fixtures
- Chromium, Firefox, WebKit, and mobile Chrome (Pixel 7 emulation) projects
- HTML and JUnit reports, with a screenshot, video, trace, and browser error log kept for each failure
- Security unit tests, a local XSS demo, and a separate live scan command
- GitHub Actions workflow that runs `npx playwright test` on push and pull request

API CRUD, database checks, Jenkins, Allure, k6, and AI evaluation are not in this repository.

## Setup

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

## Commands

```bash
npm test                      # all projects
npm run test:ui               # UI specs only
npm run test:smoke            # tests tagged @smoke
npm run test:regression       # tests tagged @regression
npm run test:mobile           # Pixel 7 emulation
npm run test:security:unit
npm run test:security:demo
npm run report                # open the last HTML report
npx playwright test --project=firefox
```

`npm test` runs the UI specs on all four projects and the local security demo on the three desktop browsers. It does not run live security probes, even if `.env` sets `SECURITY_TESTS`.

The UI tests need internet access because they run against a public demo site, so an outage or dropped connection there can fail a test. CI retries twice; local runs do not retry.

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

Checks that do not touch an external application:

```bash
npm run test:security:unit
npm run test:security:demo
```

The unit command uses Node's test runner. The demo serves one loopback page, sends one XSS query probe, and expects the value to be escaped.

Payloads live in `utils/security/payloads.js`. Classification lives in `utils/security/securityChecks.js` and is covered by `tests/security/securityChecks.unit.cjs`.

## Layout

```text
fixtures/test.js
tests/ui/            login, session, products, cart
tests/security/
pages/               loginPage, productsPage, cartPage
utils/excelReader.js
utils/money.js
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
