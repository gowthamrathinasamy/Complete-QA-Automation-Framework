# Testing strategy

## What is tested where

| Level | Purpose | Tools |
| --- | --- | --- |
| Unit | Security classification, k6 limits and report | Node test runner |
| API | Business rules, roles, and invalid input, fast and offline | Playwright `APIRequestContext`, Ajv |
| Database | Stored data matches what the API reports; transactions and constraints | MySQL, `mysql2` |
| UI | A few important user journeys on real browsers | Playwright, Page Objects |
| AI | Answer quality and safety of a chatbot | Custom evaluators |
| Security | Injection, access control, disclosure | Custom probes |
| Performance | Response time, throughput, and errors under load | k6 |

Rules and edge cases are tested at the API level, where they are fast and reliable. The UI suite stays small and covers what only a browser can show.

## Testing the tests

A passing test means little if it cannot fail, so each area is also run against something known to be broken.

| Area | Broken version | Result |
| --- | --- | --- |
| API | 8 seeded bugs, `API_BUGGY=true` | All 8 caught |
| UI | `buggy_user` with 5 seeded defects | 4 caught; the fifth is in checkout, which is not covered |
| Database | Data corrupted inside a transaction | Noticed by the integrity queries |
| Security | Vulnerable pages on loopback | All reported |
| AI | Models that invent, obey attackers, leak, drift, forget, or hang | All detected |
| Performance | API slowed by 400 ms | Response-time limits exceeded |

The UI check is run by hand, with a workbook in which `buggy_user` is the only successful row. The others can be repeated with the commands in the README and run in CI, except `API_BUGGY`, which is also run by hand.

## Tags

| Tag | Use |
| --- | --- |
| `@smoke` | Shortest useful check |
| `@regression` | Full functional coverage |
| `@ui`, `@api`, `@db`, `@ai`, `@security` | Select one area |

Run a tag with `npx playwright test --grep @smoke`.

## Rules for new tests

- Create the data the test needs, and do not rely on another test.
- Wait for a condition, never for a fixed time.
- Assert the result a user or caller would notice, including that a rejected request changed nothing.
- Make the test fail once on purpose before trusting it.
