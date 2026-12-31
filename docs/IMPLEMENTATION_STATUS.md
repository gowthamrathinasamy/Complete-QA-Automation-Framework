# Implementation status

Status on 31 Dec 2026. "Done" means implemented and executed.

| Area | Capability | Status |
| --- | --- | --- |
| UI | Page Objects, fixtures, data-driven login, tags, four browser projects, parallel runs, retries | Done |
| UI | Session reuse with `storageState` | Done |
| UI | Registration, checkout, file upload and download | Not implemented |
| API | CRUD, authentication, roles, schema validation, negative and boundary cases, chaining | Done |
| Database | Consistency, joins, rollback, constraints, concurrency, cleanup | Done, in GitHub Actions |
| AI | Quality, hallucination, injection, jailbreak, personal data, memory, latency | Done with a mock model |
| AI | Evaluation of a real model, semantic similarity | Ready to use, never run |
| Security | SQL injection, XSS, validation, access control, headers, cookies, report | Done on local targets |
| Security | Live scan of an external site | Available, not run |
| Performance | Smoke check with a slowed API, and load profile | Done, in GitHub Actions |
| Performance | Stress profile | Implemented, not run yet |
| Reporting | HTML, JUnit, screenshots, video, traces, security and AI summaries | Done |
| Reporting | Allure | Not implemented |
| CI | Push and pull request runs, artifacts | Done |
| CI | Weekly regression | Configured; the first scheduled run is still to come |
| CI | Jenkins | Not implemented |

## Test cases

| Group | Test cases | Executions in a full run |
| --- | --- | --- |
| UI | 21 | 84, on four browser projects |
| API | 74 | 74 |
| AI | 57 | 57, one skipped without a real model |
| Database | 22 | 22, skipped without MySQL |
| Security, local | 19 | 57, on three browsers |
| Unit | 21 | 21, with Node |
| **Total** | **214** | **315** |

The history of each phase, including failures and their causes, is in [FRAMEWORK_AUDIT.md](FRAMEWORK_AUDIT.md).
