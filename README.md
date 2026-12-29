# Complete QA Automation Framework

A comprehensive QA Automation Framework built using **Playwright with JavaScript**, designed to automate real-world web applications and validate application quality through UI, API, database, and security testing.

## About the Project

This project demonstrates practical QA automation skills through reusable automation scripts, Page Object Model (POM), API validations, database checks, and CI/CD integration.

The goal is to build a scalable automation framework that covers different testing scenarios found in real-world applications.

## Technologies & Tools

- **Automation:** Playwright
- **Programming Language:** JavaScript
- **Design Pattern:** Page Object Model (POM)
- **API Testing:** Playwright APIRequestContext
- **Database Testing:** SQL
- **Security Testing:** OWASP testing concepts
- **Test Reporting:** Playwright HTML Reporter
- **CI/CD:** GitHub Actions, Jenkins
- **Version Control:** Git & GitHub

## Testing Coverage

-----------------------------------------------------------------------------------

### 1. UI Automation
- Login and Registration
# Completed at 18th DEC 2026 (pages/loginPage/loginPage.js)
=> Used Data-Driven Testing (DDT). Create your excel file with the column username | password and create one folder as test-data and place the file there

-----------------------------------------------------------------------------------

- Form Validation
- Search Functionality
- Product and Cart Management
- Checkout Workflows
- File Upload and Download
- Cross-Browser Testing

### 2. API Automation
- GET, POST, PUT, PATCH and DELETE
- Status Code Validation
- Request and Response Validation
- Authentication and Authorization
- Negative and Boundary Testing
- JSON Schema Validation

### 3. Database Testing
- Data Integrity Validation
- CRUD Operations
- UI-to-Database Validation
- SQL Query Validation

### 4. Security Testing
- Authentication Testing
- Authorization Testing
- SQL Injection Testing
- Cross-Site Scripting (XSS)
- Input Validation
- Error and information disclosure checks

Security scans are opt-in and require an explicit target manifest and exact
authorized origin allowlist. The scan suite uses isolated browser contexts,
non-destructive payloads, and the existing Playwright HTML reporter. It does
not run against the application unless explicitly enabled.

### 5. CI/CD Integration
- Automated Test Execution
- GitHub Actions Workflows
- Scheduled Test Execution
- Test Reports and Failure Analysis

## Project Structure

```text
Complete-QA-Automation-Framework/
│
├── tests/
│   ├── ui/
│   ├── api/
│   ├── e2e/
│   └── security/
│
├── pages/
├── fixtures/
├── utils/
├── test-data/
├── reports/
├── test-results/
│
├── .github/
│   └── workflows/
│
├── playwright.config.js
├── package.json
└── README.md
```

## Installation & Setup

Clone the repository:

```bash
git clone <GITHUB_REPOSITORY_URL>
```

Navigate to the project:

```bash
cd Complete-QA-Automation-Framework
```

Install dependencies:

```bash
npm install
```

Install Playwright browsers:

```bash
npx playwright install
```

## Execution Commands

Run all tests:

```bash
npx playwright test
```

Run tests in headed mode:

```bash
npx playwright test --headed
```

Run a specific test folder:

```bash
npx playwright test tests/ui
```

Run tests using tags:

```bash
npx playwright test --grep "@smoke"
```

Open HTML report:

```bash
npx playwright show-report
```

-----------------------------------------------------------------------------------

### Security Testing Module

# Completed at 29th DEC 2026 (config/securityTargets.json)

The security suite is configuration-driven; it does not crawl the whole
application or discover every API automatically. Add the pages, fields, query
parameters, and endpoints you want checked to the target manifest.

The suite reads `config/securityTargets.json` by default. It does **not** read
`config/securityTargets.example.json`; that file is only a starter template.
Create your private manifest once by copying the template:

```bash
cp config/securityTargets.example.json config/securityTargets.json
```

Then replace the example target URLs, selectors, and parameter names with
those from an explicitly authorized test environment. The real manifest is
git-ignored. Set `SECURITY_ALLOWED_ORIGINS` to the exact authorized origin
(scheme, host, and optional port; no path or credentials). You can put these
settings in your local `.env`:

```dotenv
SECURITY_ALLOWED_ORIGINS=https://your-authorized-test-host.example
SECURITY_TARGETS_FILE=config/securityTargets.json
```

`SECURITY_TARGETS_FILE` is optional; it overrides the default manifest path.
The dedicated command enables security checks and validates the manifest and
allowlist before running:

```bash
SECURITY_ALLOWED_ORIGINS=https://your-authorized-test-host.example \
npm run test:security
```

For a local test application, allowlist its exact local HTTP origin. Do not
put credentials in URLs.

There are three separate sources of test data:

- **Application targets and selectors:** `config/securityTargets.json`.
- **Security probe strings:** `utils/security/payloads.js`.
- **Allowed origins and optional manifest path:** environment variables or
  your local `.env`.

The manifest supports:

- `queryParams`: URL query parameters checked with the SQL, XSS, and input
  validation payload sets.
- `inputs`: explicit CSS selectors for relevant fields. Each input can limit
  checks with `checks`; fields are filled but not submitted by default.
- Dropdowns can use `"control": "select"` and an `options` array of exact
  existing option labels. These are validation-only checks; SQL/XSS strings
  are not forced into enumerated controls.
- `submitSelector`: only used with `safeToSubmit: true`. Set this only for a
  form operation independently verified as non-destructive in the test
  environment.
- `api`: API endpoints on an allowlisted origin, with explicit query/body
  parameter names.
  `GET`, `HEAD`, and `OPTIONS` are supported. `POST` requires a body template
  and explicit `nonDestructive: true`; do not use it for operations that
  create, update, or delete application data. Other methods, including
  `DELETE`, are rejected.
- `accessControl`: optional anonymous access check, with configured denial
  signals (`statusCodes`, `urlPattern`, and/or `selector`). A `storageState`
  path can be provided to exercise a lower-privilege test account; keep that
  state file private and use only a dedicated test account.

Example:

```json
{
  "targets": [
    {
      "name": "Product search",
      "url": "https://your-authorized-test-host.example/search",
      "queryParams": ["q"],
      "inputs": [
        {
          "name": "search",
          "selector": "input[type='search']",
          "checks": ["sql", "xss", "validation"]
        }
      ],
      "api": [
        {
          "name": "search API",
          "url": "https://your-authorized-test-host.example/api/search",
          "method": "GET",
          "queryParams": ["q"]
        }
      ],
      "accessControl": {
        "expectedDenied": {
          "statusCodes": [401, 403],
          "urlPattern": "/login",
          "selector": "form#login"
        }
      }
    }
  ]
}
```

Run the security helper checks without contacting an application:

```bash
npm run test:security:unit
```

Run the local end-to-end demo without contacting an application:

```bash
npm run test:security:demo
```

This starts a temporary mock page on loopback, sends one XSS query probe to
that page, and verifies the response renders the value as escaped text.

To run the configured security suite together with the normal regression
tests, explicitly enable it:

```bash
SECURITY_TESTS=true \
SECURITY_ALLOWED_ORIGINS=https://your-authorized-test-host.example \
npx playwright test
```

Each scan attaches a JSON finding to the Playwright HTML report, including
category, sanitized URL, parameter, probe, expected/actual behavior, evidence,
severity, and result (`PASS`, `FAIL`, or `NEEDS REVIEW`). Specific database
diagnostics, exposed implementation details/secrets, and detected executable
or active XSS markup fail the check. A generic server error is marked
`NEEDS REVIEW`, not automatically treated as a vulnerability. Likely tokens,
passwords, and credentials are redacted from report evidence. Redirects and
subresources outside the explicit origin allowlist are not followed.
Fields without an approved submit action are reported as `NEEDS REVIEW` for
server-side behavior rather than being reported as fully tested.

Add payloads in `utils/security/payloads.js`. To add a detector or adjust
classification, update `utils/security/securityChecks.js` and cover it in
`tests/security/securityChecks.unit.cjs`. Add only explicitly named,
relevant selectors/endpoints to the target manifest; do not scan every
form control indiscriminately. New API write probes must remain non-destructive
and be explicitly approved in the target manifest.

-----------------------------------------------------------------------------------

## Project Goals

- Develop a reusable and maintainable automation framework.
- Automate real-world business workflows.
- Improve test coverage through UI, API, and database validation.
- Integrate automated testing into CI/CD pipelines.
- Demonstrate practical QA engineering skills.

## Author

**Gowtham R**

QA Automation Engineer | Playwright (JavaScript) | Manual Testing | API Testing | SQL

# For any questions or clarifications, feel free to connect with me directly on LinkedIn: linkedin.com/in/gowtham-r-955041229