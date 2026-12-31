# Security testing

Scan only systems you own or have written permission to test.

## Safeguards

- A normal test run never sends live probes, even if `.env` sets `SECURITY_TESTS`.
- Every target must match an exact entry in `SECURITY_ALLOWED_ORIGINS`.
- Fields are filled but not submitted unless the target marks the form as safe to submit.
- Secrets are removed from evidence before it is written to a report.

## Live scans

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

## A defect this module had

The first version checked each request against the allowlist but did not see redirects, because Playwright does not call route handlers for them. A page on an approved site could therefore send the browser to another one. WebSockets had the same gap. Both were reproduced with failing tests on loopback servers and then fixed; the tests are in `tests/security/safeguards.spec.js`.
