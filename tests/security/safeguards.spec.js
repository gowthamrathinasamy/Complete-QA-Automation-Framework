const http = require("node:http");
const { test: base, expect } = require("@playwright/test");
const {
  getPayloads,
  runAccessControlProbe,
  runHeaderCheck,
  runInputProbe,
  runQueryProbe,
} = require("../../utils/security/securityRunner");

// Every server here is on loopback. "outside" stands in for a host that is not on the allowlist.
async function listen(handler) {
  const server = http.createServer(handler);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return {
    server,
    origin: `http://127.0.0.1:${server.address().port}`,
    async stop() {
      const closed = new Promise((resolve) => server.close(resolve));
      server.closeAllConnections();
      await closed;
    },
  };
}

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);
}

const test = base.extend({
  outside: async ({}, use) => {
    const contacts = [];
    const site = await listen((request, response) => {
      contacts.push(request.url);
      response.end("outside");
    });
    site.server.on("upgrade", (request, socket) => {
      contacts.push(`websocket ${request.url}`);
      socket.destroy();
    });
    await use({ origin: site.origin, contacts });
    await site.stop();
  },

  app: async ({ outside }, use) => {
    const writes = [];
    const site = await listen((request, response) => {
      const url = new URL(request.url, "http://127.0.0.1");
      const query = url.searchParams.get("q") || "";
      const redirects = {
        "/redirect-outside": `${outside.origin}/redirected`,
        "/redirect-twice": "/redirect-outside",
        "/private": "/login",
        "/save-then-redirect": "/saved",
      };
      if (request.method === "POST") {
        writes.push(url.pathname);
      }
      if (redirects[url.pathname]) {
        response.writeHead(302, { location: redirects[url.pathname] });
        response.end();
        return;
      }
      if (url.pathname === "/api/fails") {
        response.writeHead(500, { "content-type": "application/json" });
        response.end('{"error":"SQLSTATE[42000]: Syntax error"}');
        return;
      }
      const headers = {
        "/hardened": {
          "content-security-policy": "default-src 'self'; frame-ancestors 'none'",
          "x-content-type-options": "nosniff",
          "set-cookie": "session_id=demo; HttpOnly; SameSite=Lax",
        },
        "/readable-session": { "set-cookie": "session_id=demo-value; SameSite=Lax" },
      };
      const pages = {
        "/safe": `<p>${escapeHtml(query)}</p>`,
        "/safe-with-own-handler": `<body onload="void 0"><p>${escapeHtml(query)}</p></body>`,
        "/reflects-input": `<p>${query}</p>`,
        "/sql-error": query.includes("'") ? "<p>You have an error in your SQL syntax</p>" : "<p>ok</p>",
        "/sql-tutorial": `<p>How to fix an SQL syntax error</p><p>${escapeHtml(query)}</p>`,
        "/login": "<form id='login'></form>",
        "/open-admin": "<h1>Admin</h1>",
        "/denied-signed-in": "<p id='denied'>Access denied</p><button id='log-out'>Log out</button>",
        "/form-api-error": `<input id="field"><button id="send" onclick="fetch('/api/fails', { method: 'POST', body: '{}' })">Send</button>`,
        "/form-redirect": '<form method="post" action="/save-then-redirect"><input id="field" name="field"><button id="send">Send</button></form>',
        "/form-no-request": '<input id="field"><button id="send" type="button">Send</button>',
        "/opens-websocket": `<script>new WebSocket("${outside.origin.replace("http", "ws")}/socket")</script>`,
      };
      response.writeHead(200, { "content-type": "text/html; charset=utf-8", ...headers[url.pathname] });
      response.end(pages[url.pathname] || "ok");
    });
    await use({ origin: site.origin, writes });
    await site.stop();
  },

  probe: async ({ app, browser }, use, testInfo) => {
    await use((path, category = "xss", payload = getPayloads(category)[0]) =>
      runQueryProbe({
        browser,
        target: { name: `Seeded example ${path}`, url: `${app.origin}${path}` },
        parameter: "q",
        category,
        payload,
        allowedOrigins: [app.origin],
        testInfo,
      }),
    );
  },

  submit: async ({ app, browser }, use, testInfo) => {
    await use((path) =>
      runInputProbe({
        browser,
        target: { name: `Seeded example ${path}`, url: `${app.origin}${path}` },
        input: { name: "field", selector: "#field", submitSelector: "#send", safeToSubmit: true },
        category: "sql",
        payload: getPayloads("sql")[0],
        allowedOrigins: [app.origin],
        testInfo,
      }),
    );
  },

  checkAccess: async ({ app, browser }, use, testInfo) => {
    await use((path, accessControl) =>
      runAccessControlProbe({
        browser,
        target: { name: `Seeded example ${path}`, url: `${app.origin}${path}` },
        accessControl,
        allowedOrigins: [app.origin],
        testInfo,
      }),
    );
  },
});

test.describe("Origin allowlist", { tag: "@security" }, () => {
  test("a redirect to another origin is not followed", async ({ outside, probe }) => {
    await expect(probe("/redirect-outside")).rejects.toThrow(/outside SECURITY_ALLOWED_ORIGINS/);
    expect(outside.contacts).toEqual([]);
  });

  test("a chain of redirects is stopped before it leaves", async ({ outside, probe }) => {
    await expect(probe("/redirect-twice")).rejects.toThrow(/outside SECURITY_ALLOWED_ORIGINS/);
    expect(outside.contacts).toEqual([]);
  });

  test("a WebSocket to another origin is not opened", async ({ outside, probe }) => {
    await probe("/opens-websocket");
    expect(outside.contacts).toEqual([]);
  });
});

test.describe("XSS detection", { tag: "@security" }, () => {
  for (const [index, payload] of getPayloads("xss").entries()) {
    test(`reflected markup is reported: payload ${index + 1}`, async ({ probe }) => {
      expect((await probe("/reflects-input", "xss", payload)).result).toBe("FAIL");
    });
  }

  test("a safe page with its own onload handler is not reported", async ({ probe }) => {
    expect((await probe("/safe-with-own-handler")).result).toBe("PASS");
  });
});

test.describe("SQL error detection", { tag: "@security" }, () => {
  test("an error caused by the probe is a failure", async ({ probe }) => {
    expect((await probe("/sql-error", "sql")).result).toBe("FAIL");
  });

  test("the same words on the page before the probe only need review", async ({ probe }) => {
    expect((await probe("/sql-tutorial", "sql")).result).toBe("NEEDS REVIEW");
  });

  test("an error returned to a background request after submitting is a failure", async ({ submit }) => {
    expect((await submit("/form-api-error")).result).toBe("FAIL");
  });
});

test.describe("Form submission", { tag: "@security" }, () => {
  test("a form that redirects is submitted exactly once", async ({ app, submit }) => {
    expect((await submit("/form-redirect")).result).toBe("PASS");
    expect(app.writes).toEqual(["/save-then-redirect"]);
  });

  test("a submit that sends nothing is not reported as tested", async ({ submit }) => {
    expect((await submit("/form-no-request")).result).toBe("NEEDS REVIEW");
  });
});

test.describe("Access control checks", { tag: "@security" }, () => {
  const deniedByLogin = { expectedDenied: { urlPattern: "/login$" } };
  const signedIn = { storageState: { cookies: [], origins: [] }, signedInSelector: "#log-out", role: "customer" };

  test("a redirect to login counts as denied", async ({ checkAccess }) => {
    expect((await checkAccess("/private", deniedByLogin)).result).toBe("PASS");
  });

  test("an open admin page is a failure", async ({ checkAccess }) => {
    expect((await checkAccess("/open-admin", deniedByLogin)).result).toBe("FAIL");
  });

  test("a signed-in user who is refused passes", async ({ checkAccess }) => {
    const finding = await checkAccess("/denied-signed-in", { ...signedIn, expectedDenied: { selector: "#denied" } });
    expect(finding).toMatchObject({ result: "PASS", category: "authorization", parameter: "customer" });
  });

  test("an expired session is not mistaken for a correct denial", async ({ checkAccess }) => {
    expect((await checkAccess("/private", { ...signedIn, ...deniedByLogin })).result).toBe("NEEDS REVIEW");
  });
});

test.describe("Header and cookie checks", { tag: "@security" }, () => {
  const expected = { "/hardened": "PASS", "/safe": "NEEDS REVIEW", "/readable-session": "FAIL" };
  for (const [path, result] of Object.entries(expected)) {
    test(`${path} is reported as ${result}`, async ({ app, request }, testInfo) => {
      const target = { name: `Seeded example ${path}`, url: `${app.origin}${path}` };
      const finding = await runHeaderCheck({ request, target, testInfo });
      expect(finding.result, JSON.stringify(finding)).toBe(result);
      expect(JSON.stringify(finding)).not.toContain("demo-value");
    });
  }
});
