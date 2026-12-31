# Complete QA Automation Framework

[![Playwright Tests](https://github.com/gowthamrathinasamy/Complete-QA-Automation-Framework/actions/workflows/playwright.yml/badge.svg)](https://github.com/gowthamrathinasamy/Complete-QA-Automation-Framework/actions/workflows/playwright.yml)
[![Performance](https://github.com/gowthamrathinasamy/Complete-QA-Automation-Framework/actions/workflows/performance.yml/badge.svg)](https://github.com/gowthamrathinasamy/Complete-QA-Automation-Framework/actions/workflows/performance.yml)

UI, API, database, security, AI, and performance testing in one JavaScript project, built with Playwright, MySQL, and k6. It runs from a fresh clone without accounts, keys, or private files.

![Playwright HTML report of a full run](docs/images/html-report.png)

## What it demonstrates

| Area | Highlights |
| --- | --- |
| **UI** | Page Objects, fixtures, and Excel-driven login on Chromium, Firefox, WebKit, and mobile Chrome |
| **API** | CRUD, authentication, roles, boundaries, and OpenAPI schema validation; 74 tests in seconds, offline |
| **Database** | API results compared with MySQL rows, rollback, and simultaneous orders for limited stock |
| **Security** | SQL injection, XSS, access control, headers, and cookies, limited to an exact allowlist |
| **AI** | A RAG chatbot tested for hallucination, prompt injection, jailbreaks, and personal data leaks |
| **Performance** | k6 smoke, load, and stress profiles with pass limits |
| **CI/CD** | GitHub Actions on every push and pull request, with MySQL and k6 jobs and downloadable reports |

## The tests are tested

Every area is also run against something deliberately broken:

- The API has 8 seeded bugs, and the suite catches **all 8**.
- The demo shop has an account with 5 seeded defects, and the UI suite catches **4**. The fifth is in checkout, which is not covered.
- Chatbot models that invent facts, obey attackers, or leak data are **all detected**.
- The hallucination check was measured against 24 labelled answers: **89% precision, 67% recall**. It is a first filter, not a guarantee.
- Each k6 run first slows the API down and must notice.

## Quick start

Node.js 22 or newer is required.

```bash
git clone https://github.com/gowthamrathinasamy/Complete-QA-Automation-Framework
cd Complete-QA-Automation-Framework
npm install
npx playwright install
npm test
npm run report
```

The API and AI tests need no browser and no internet: `npm run test:api` and `npm run test:ai`.

## Commands

| Command | Runs |
| --- | --- |
| `npm test` | Everything except performance and live tests |
| `npm run test:ui` | UI tests on all four browser projects |
| `npm run test:api` | API tests |
| `npm run test:ai` | Chatbot tests with the built-in mock model |
| `npm run test:db` | MySQL tests; skipped unless `DB_HOST` is set |
| `npm run test:smoke`, `npm run test:regression`, `npm run test:mobile` | Tests by tag or device |
| `npm run test:security:demo` | Security tests on local pages |
| `npm run test:security:unit`, `npm run test:perf:unit` | Unit tests |
| `npm run test:perf -- load` | k6 load profile; needs k6 |
| `npm run test:security:live` | Live scan of an authorized site; needs an allowlist and a target file |
| `npm run test:ai:live` | Chatbot tests with a real model; may cost money |

To change settings, copy `.env.example` to `.env`.

## Architecture

```mermaid
flowchart LR
  specs["Test specs"] --> fixtures["Fixtures"]
  fixtures --> pages["Page Objects"] --> shop["Nova Shop demo"]
  fixtures --> client["API client and contract"] --> api["Local practice API"]
  fixtures --> orders["Order service"] --> mysql[("MySQL")]
  fixtures --> bot["Support chatbot"]
  k6["k6"] --> api
```

## Documentation

| Guide | Contents |
| --- | --- |
| [Architecture](docs/ARCHITECTURE.md) | Structure, design decisions, fixtures, test data |
| [Testing strategy](docs/TESTING_STRATEGY.md) | What is tested where, and how the tests are checked |
| [API and database](docs/API_TESTING.md) | Coverage, seeded bugs, MySQL setup |
| [AI](docs/AI_TESTING.md) | Evaluation methods, measured accuracy, limits |
| [Security](docs/SECURITY_TESTING.md) | Safeguards, live scans, a defect found and fixed |
| [Performance](docs/PERFORMANCE_TESTING.md) | Profiles and limits |
| [CI/CD](docs/CI_CD_GUIDE.md) | Workflows, reports, investigating failures |
| [Implementation status](docs/IMPLEMENTATION_STATUS.md) | What is done, what is not, test counts |

## Known limits

- UI tests use a public demo site, so an outage there can fail them.
- AI scores come from a mock model. No real model has been evaluated.
- Checkout and registration are not covered. Allure and Jenkins are not included.
- `xlsx` has a high-severity advisory with no fix on npm. This project reads only its own workbook.

## Credits

The UI tests use Nova Shop by [PracticeQAAutomation](https://www.practiceqaautomation.com). The bundled practice API is by the same author, under the MIT licence.

## Author

**Gowtham R**, QA Automation Engineer

[LinkedIn](https://www.linkedin.com/in/gowtham-r-955041229)
