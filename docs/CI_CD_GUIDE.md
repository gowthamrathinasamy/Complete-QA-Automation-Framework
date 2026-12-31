# CI/CD guide

## Workflows

| Workflow | Job | Runs on | What it does |
| --- | --- | --- | --- |
| Playwright Tests | `test` | Push, pull request, weekly, on demand | API, AI, UI on four browser projects, and local security tests |
| Playwright Tests | `database` | The same | API and database tests against a MySQL 8.4 container |
| Performance | `k6` | On demand, weekly, and when performance files change | Slow-API check, then a load profile |

No secrets are needed. Live security scans and live AI tests never run in CI.

## Reports

Download these from the **Artifacts** section of a run. They are kept for 30 days.

| Artifact | Contents |
| --- | --- |
| `playwright-report` | HTML report, JUnit XML, security summary, AI evaluation |
| `database-report` | HTML report and JUnit XML of the MySQL tests |
| `performance-report` | k6 results as Markdown and JSON |

Open an HTML report with `npx playwright show-report path/to/playwright-report`. A failed test includes its screenshot, video, trace, and browser errors.

## Retries

Browser tests are retried once locally and twice in CI, because they use a public site over the internet. A test that passes on retry is reported as flaky. The other tests are retried only in CI.

## When a run fails

1. Open the failed test in the HTML report and read `browser-diagnostics.txt`. Failed downloads from the demo site point to a network problem, not a defect.
2. Open the trace to see each step: `npx playwright show-trace trace.zip`.
3. Reproduce it locally: `npx playwright test tests/ui/cart.spec.js --project=firefox`.
