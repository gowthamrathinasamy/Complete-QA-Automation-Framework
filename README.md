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