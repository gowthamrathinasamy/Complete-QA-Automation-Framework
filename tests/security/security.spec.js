const { test, expect } = require("@playwright/test");
const { loadSecurityConfig } = require("../../utils/security/securityChecks");
const {
  getPayloads,
  runAccessControlProbe,
  runApiProbe,
  runInputProbe,
  runQueryProbe,
} = require("../../utils/security/securityRunner");

const securityConfig = loadSecurityConfig();
const securityEnabled = securityConfig !== null;
const categoryPayloads = {
  sql: getPayloads("sql"),
  xss: getPayloads("xss"),
  validation: getPayloads("validation"),
};

test.describe("Opt-in security checks", () => {
  test.skip(
    !securityEnabled,
    "Live security scans stay off until npm run test:security:live is used with an allowlist and target manifest.",
  );
  if (!securityEnabled) {
    test("security scans are disabled by default", async () => {});
  }

  for (const target of securityConfig?.targets || []) {
    for (const parameter of target.queryParams || []) {
      for (const [category, payloads] of Object.entries(categoryPayloads)) {
        for (const [index, payload] of payloads.entries()) {
          test(`${target.name} URL parameter ${parameter} ${category} probe ${index + 1}`, async (
            { browser },
            testInfo,
          ) => {
            const finding = await runQueryProbe({
              browser,
              target,
              parameter,
              category,
              payload,
              allowedOrigins: securityConfig.allowedOrigins,
              testInfo,
            });
            expect(finding.result, JSON.stringify(finding)).not.toBe("FAIL");
          });
        }
      }
    }

    for (const input of target.inputs || []) {
      const probes =
        input.control === "select"
          ? (input.options || []).map((payload) => ({ category: "validation", payload }))
          : (input.checks || ["sql", "xss", "validation"]).flatMap((category) =>
              getPayloads(category).map((payload) => ({ category, payload })),
          );
      for (const [index, { category, payload }] of probes.entries()) {
        test(`${target.name} input ${input.name} ${category} probe ${index + 1}`, async (
          { browser },
          testInfo,
        ) => {
          const finding = await runInputProbe({
            browser,
            target,
            input,
            category,
            payload,
            allowedOrigins: securityConfig.allowedOrigins,
            testInfo,
          });
          expect(finding.result, JSON.stringify(finding)).not.toBe("FAIL");
        });
      }
    }

    for (const endpoint of target.api || []) {
      const parameters = [
        ...(endpoint.queryParams || []),
        ...(endpoint.bodyParams || []),
      ];
      for (const parameter of parameters) {
        for (const category of ["sql", "xss", "validation"]) {
          for (const [index, payload] of getPayloads(category).entries()) {
            test(`${target.name} API ${endpoint.name} parameter ${parameter} ${category} probe ${index + 1}`, async (
              { request },
              testInfo,
            ) => {
              const finding = await runApiProbe({
                request,
                target,
                endpoint,
                parameter,
                category,
                payload,
                testInfo,
              });
              expect(finding.result, JSON.stringify(finding)).not.toBe("FAIL");
            });
          }
        }
      }
    }

    if (target.accessControl) {
      test(`${target.name} access control`, async ({ browser }, testInfo) => {
        const finding = await runAccessControlProbe({
          browser,
          target,
          allowedOrigins: securityConfig.allowedOrigins,
          testInfo,
        });
        expect(finding.result, JSON.stringify(finding)).not.toBe("FAIL");
      });
    }
  }
});
