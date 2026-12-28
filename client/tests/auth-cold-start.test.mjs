import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { readFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import jwt from "jsonwebtoken";

// CHROME_BIN=/path/to/chrome pnpm --filter @feedbaker/client test:browser
const origin = "http://127.0.0.1:3300";
const secret = "local-auth-smoke-test";
const cookieName = "auth_smoke";
const user = {
  user_id: "929bbd36-e21e-4dae-aa83-b57bc58a864c",
  name: "Smoke Test",
  email: "smoke@example.com",
  is_admin: true,
};

const owner = {
  user_id: "568931b6-6b91-4752-94f1-131210b628c2",
  name: "Regular Owner",
  email: "owner@example.com",
  is_admin: false,
};
const siteId = "88b5240b-13f1-4317-aeec-5dd8f27175af";
const missingSite = "43bff32e-df20-4983-9668-7b5cf6769dc4";
const feedbackId = "11b9a740-bec2-4cbe-958a-3bd0ebda6263";
const date = "2026-01-01T10:00:00Z";
const site = { site_id: siteId, owner_id: owner.user_id, name: "Smoke Site", created_on: date, updated_on: date };

async function startApi(t) {
  function json(response, status, body) {
    response.writeHead(status, { "Content-Type": "application/json" });
    response.end(JSON.stringify(body));
  }
  function feedback(body, isPublic) {
    return { feedback_id: feedbackId, site_id: siteId, site_owner_id: owner.user_id,
      body, author: "Visitor", public: isPublic, created_on: date, updated_on: date };
  }

  const api = { reads: [], failSite: false, injectPrivate: false, demoted: false, transferred: false, siteDeleted: false, holdAdmin: false, releaseAdmin: null };
  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url, origin);
    const cookie = request.headers.cookie;
    api.reads.push({ pathname, cookie });

    const token = cookie?.match(new RegExp(`(?:^|; )${cookieName}=([^;]+)`))?.[1];
    let viewer;
    try {
      if (token) viewer = jwt.verify(token, secret);
    } catch {
      // Invalid cookies follow the anonymous API path.
    }
    if (viewer?.user_id === user.user_id && api.demoted) viewer.is_admin = false;

    if (pathname === "/api/profile") {
      return viewer ? json(response, 200, viewer) : json(response, 401, {});
    }
    if (pathname === `/api/users/${owner.user_id}` && request.method === "DELETE") {
      if (viewer?.user_id !== owner.user_id || request.headers["x-csrf-token"] !== "smoke-csrf") {
        return json(response, 403, {});
      }
      response.setHeader("Set-Cookie", `${cookieName}=; Max-Age=0; Path=/; HttpOnly`);
      return json(response, 200, owner);
    }
    if (pathname === "/api/users") {
      const search = new URL(request.url, origin).searchParams.get("searchText");
      if (!viewer?.is_admin || search === "resource-denied") return json(response, 403, {});
      return json(response, 200, { users: [owner], totalCount: 1 });
    }
    if (pathname === `/api/sites/${missingSite}`) return json(response, 404, {});
    if (pathname === `/api/sites/${siteId}`) {
      if (api.siteDeleted) return json(response, 404, {});
      if (api.failSite) return json(response, 500, {});
      return json(response, 200, {
        ...site,
        owner_id: api.transferred ? user.user_id : owner.user_id,
        summary: "Verified summary example",
      });
    }
    if (pathname === "/api/sites") {
      return json(response, 200, { sites: [{ ...site, feedback_count: 1 }], totalCount: 1 });
    }
    if (pathname === "/api/feedback") {
      if (viewer?.is_admin && api.holdAdmin) {
        api.releaseAdmin = () => json(response, 200, { feedback: [feedback("Late admin private", false)], totalCount: 1, canManage: true });
        return;
      }
      const ownsSite = viewer?.user_id === (api.transferred ? user.user_id : owner.user_id);
      const result = ownsSite
        ? feedback("Owner private example", false)
        : viewer?.is_admin
          ? feedback("Admin private example", false)
          : api.injectPrivate
            ? feedback("Private DTO must be rejected", false)
            : feedback("Public example", true);
      return json(response, 200, { feedback: [result], totalCount: 1, canManage: Boolean(ownsSite || viewer?.is_admin) });
    }
    return json(response, 404, {});
  });
  server.listen(3301, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  return api;
}

async function waitFor(probe, description, timeout = 8_000) {
  const end = Date.now() + timeout;
  do {
    const value = await probe();
    if (value) return value;
    await delay(50);
  } while (Date.now() < end);
  assert.fail(`Timed out waiting for ${description}`);
}

async function startBrowser(t) {
  const directory = await mkdtemp(join(tmpdir(), "feedbaker-auth-"));
  const chrome = spawn(process.env.CHROME_BIN, [
    "--headless",
    "--no-first-run",
    ...(process.env.CI && process.platform === "linux" ? ["--no-sandbox"] : []),
    "--no-default-browser-check",
    "--remote-debugging-port=0",
    `--user-data-dir=${directory}`,
    "about:blank",
  ], { stdio: "ignore" });
  let socket;
  t.after(async () => {
    socket?.close();
    if (chrome.exitCode === null && chrome.signalCode === null) {
      const exited = once(chrome, "exit");
      chrome.kill();
      await exited;
    }
    // Chrome subprocesses can still be flushing the profile after the parent exits.
    await rm(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  const port = await waitFor(async () => {
    const file = await readFile(join(directory, "DevToolsActivePort"), "utf8").catch(() => "");
    return file.split("\n")[0];
  }, "Chrome DevTools port");
  const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then((res) => res.json());
  socket = new WebSocket(targets.find(({ type }) => type === "page").webSocketDebuggerUrl);
  await once(socket, "open");

  const calls = new Map();
  let nextId = 0;
  let onRequest;
  socket.addEventListener("message", ({ data }) => {
    const { id, result, error, method, params } = JSON.parse(data);
    if (method === "Fetch.requestPaused") onRequest(params);
    if (!calls.has(id)) return;
    const { resolve, reject } = calls.get(id);
    calls.delete(id);
    if (error) reject(new Error(error.message));
    else resolve(result);
  });

  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++nextId;
    calls.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => {
    const { result, exceptionDetails } = await send("Runtime.evaluate", {
      expression,
      returnByValue: true,
    });
    if (exceptionDetails) throw new Error(result.description);
    return result.value;
  };

  await send("Network.enable");
  await send("Network.setCacheDisabled", { cacheDisabled: true });
  await send("Page.enable");
  await send("Page.addScriptToEvaluateOnNewDocument", {
    source: `
      window.testVitals = { lcp: null, cls: 0 };
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          window.testVitals.lcp = { ms: entry.startTime, text: entry.element?.textContent?.trim().slice(0, 100) };
        }
      }).observe({type: "largest-contentful-paint", buffered: true});
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (!entry.hadRecentInput) window.testVitals.cls += entry.value;
        }
      }).observe({type: "layout-shift", buffered: true});
    `,
  });
  const requests = [];
  onRequest = (request) => requests.push(request);
  await send("Fetch.enable", {
    patterns: [
      { urlPattern: `${origin}/api/profile*` },
      { urlPattern: `${origin}/api/auth/google*` },
      { urlPattern: "https://accounts.google.com/gsi/client*" },
    ],
  });
  const fulfill = (request, responseCode, body, headers = []) => send("Fetch.fulfillRequest", {
    requestId: request.requestId,
    responseCode,
    responseHeaders: [
      { name: "Content-Type", value: typeof body === "string" ? "application/javascript" : "application/json" },
      ...headers,
    ],
    body: Buffer.from(typeof body === "string" ? body : JSON.stringify(body)).toString("base64"),
  });
  const take = async (path) => {
    const request = await waitFor(
      () => requests.find((entry) => new URL(entry.request.url).pathname === path),
      path,
    );
    requests.splice(requests.indexOf(request), 1);
    return request;
  };
  return {
    send, evaluate, requests, fulfill, take,
    navigate: (path) => send("Page.navigate", { url: `${origin}${path}` }),
    text: (selector) => evaluate(`document.querySelector(${JSON.stringify(selector)})?.textContent`),
    click: (selector) => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`),
  };
}

test("public rendering and protected session states against an isolated API", { timeout: 160_000 }, async (t) => {
  assert.ok(process.env.CHROME_BIN, "Set CHROME_BIN to a Chromium or Chrome executable.");
  const api = await startApi(t);
  const next = spawn(process.execPath, [
    new URL("../node_modules/next/dist/bin/next", import.meta.url).pathname,
    "start", "-H", "127.0.0.1", "-p", "3300",
  ], {
    cwd: new URL("..", import.meta.url),
    env: { ...process.env, HOSTNAME: "127.0.0.1", COOKIE_NAME: cookieName, API_URL: "http://127.0.0.1:3301", JWT_SECRET: secret },
    stdio: "inherit",
  });
  t.after(async () => {
    if (next.exitCode === null && next.signalCode === null) {
      next.kill();
      await once(next, "exit");
    }
  });

  const landing = await waitFor(async () => {
    const res = await fetch(origin).catch(() => null);
    return res?.ok ? res.text() : null;
  }, "production Next.js");
  assert.match(landing, /Gather User Feedback/);
  const help = await fetch(`${origin}/help`);
  assert.equal(help.status, 200);
  assert.match(await help.text(), /Public Endpoints/);
  for (const [path, destination] of [
    ["/profile", "/login"],
    ["/users", "/"],
    ["/sites/new", "/sites"],
    ["/sites/929bbd36-e21e-4dae-aa83-b57bc58a864c/edit", "/sites"],
  ]) {
    const response = await fetch(origin + path, { redirect: "manual" });
    if (response.status === 200) {
      // Next can stream the loading boundary before it knows the redirect.
      assert.ok((await response.text()).includes(`;${destination};307;`), path);
    } else {
      assert.equal(response.status, 307, path);
      assert.equal(response.headers.get("location"), destination, path);
    }
  }
  const ordinaryUser = jwt.sign({ ...user, is_admin: false }, secret, { expiresIn: "5m" });
  const users = await fetch(`${origin}/users`, {
    redirect: "manual",
    headers: { Cookie: `${cookieName}=${ordinaryUser}; unrelated_cookie=ignored` },
  });
  assert.equal(users.status, 307);
  assert.equal(users.headers.get("location"), "/");
  assert.equal(api.reads.filter(({ pathname }) => pathname === "/api/profile").at(-1)?.cookie, `${cookieName}=${ordinaryUser}`);

  const browser = await startBrowser(t);
  const profilePath = "/api/profile";
  await browser.navigate("/");
  const pending = await browser.take(profilePath);
  assert.match(await browser.text("h1"), /Gather User Feedback/);
  assert.equal(await browser.text('nav a[href="/login"]'), undefined);
  assert.equal(await browser.text('nav a[href="/profile"]'), undefined);
  await delay(15_000);
  assert.match(await browser.text("h1"), /Gather User Feedback/);
  t.diagnostic(JSON.stringify(await browser.evaluate("window.testVitals")));
  await browser.click('nav a[href="/help"]');
  await waitFor(() => browser.evaluate('document.body.innerText.includes("Public Endpoints")'), "Help during the pending profile request");
  await browser.fulfill(pending, 401, {});
  await waitFor(() => browser.text('nav a[href="/login"]'), "Sign In after 401");
  assert.equal(browser.requests.length, 0, "One profile request across landing and Help, with no 401 retry");

  await browser.navigate("/");
  const offline = await browser.take(profilePath);
  await browser.send("Fetch.failRequest", { requestId: offline.requestId, errorReason: "InternetDisconnected" });
  await waitFor(() => browser.text("nav button"), "navigation retry after network failure");
  assert.match(await browser.text("h1"), /Gather User Feedback/);
  await browser.click("nav button");
  await browser.fulfill(await browser.take(profilePath), 503, {});
  await waitFor(() => browser.text("nav button"), "navigation retry after HTTP 503");
  await browser.click("nav button");
  await browser.fulfill(await browser.take(profilePath), 401, {});
  await waitFor(() => browser.text('nav a[href="/login"]'), "recovery after a failed profile request");

  async function signIn(account, fromNav = false) {
    let staleProfile;
    if (fromNav) {
      await browser.click('nav a[href="/login"]');
    } else {
      await browser.navigate("/login");
      staleProfile = await browser.take(profilePath);
    }
    const google = await browser.take("/gsi/client");
    await browser.fulfill(google, 200, `
      window.google = { accounts: { id: {
        initialize: ({callback}) => { window.googleSignIn = callback; },
        renderButton: (container) => {
          const button = document.createElement('button');
          button.id = 'fake-google';
          button.onclick = () => window.googleSignIn({credential: 'mock-google-credential'});
          container.append(button);
        },
        cancel: () => {}
      } } };
    `);
    await waitFor(() => browser.evaluate('!!document.querySelector("#fake-google")'), "Google sign-in button");
    await browser.click("#fake-google");
    const login = await browser.take("/api/auth/google");
    assert.match(login.request.postData, /mock-google-credential/);
    const session = jwt.sign(account, secret, { expiresIn: "5m" });
    await browser.fulfill(login, 200, { message: "Authenticated", userPayload: account }, [
      { name: "Set-Cookie", value: `${cookieName}=${session}; Path=/; HttpOnly; SameSite=Lax` },
    ]);
    const refreshed = await browser.take(profilePath);
    // Chromium may have already canceled the profile request started before login.
    if (staleProfile) await browser.fulfill(staleProfile, 401, {}).catch(() => {});
    await browser.fulfill(refreshed, 200, jwt.decode(session));
    await waitFor(() => browser.text('nav a[href="/profile"]'), "signed-in navigation");
    await waitFor(() => browser.evaluate(`document.body.innerText.includes(${JSON.stringify(`Welcome, ${account.name}`)})`), "signed-in profile");
    return session;
  }

  const session = await signIn(user);
  await waitFor(() => browser.text('nav a[href="/users"]'), "admin navigation");

  await browser.click('nav a[href="/users"]');
  await waitFor(() => browser.evaluate('document.body.innerText.includes("owner@example.com")'), "admin list");

  await browser.evaluate('history.pushState(null, "", "/users?search=resource-denied")');
  await browser.fulfill(await browser.take(profilePath), 200, jwt.decode(session));
  await waitFor(() => browser.text('p[role="alert"]'), "resource-specific denial");
  assert.ok(await browser.text('nav a[href="/profile"]'));
  assert.ok(await browser.text('nav a[href="/users"]'));
  assert.equal(browser.requests.length, 0, "A persistent 403 only rechecks the profile once");

  await browser.navigate("/users");
  await browser.fulfill(await browser.take(profilePath), 200, jwt.decode(session));
  await waitFor(() => browser.evaluate('document.body.innerText.includes("owner@example.com")'), "admin list before demotion");
  api.demoted = true;
  await browser.evaluate('history.pushState(null, "", "/users?search=demoted")');
  await browser.fulfill(await browser.take(profilePath), 200, { ...jwt.decode(session), is_admin: false });
  await waitFor(() => browser.evaluate('location.pathname === "/"'), "demoted admin redirected");
  assert.equal(await browser.text('nav a[href="/users"]'), undefined);
  assert.equal(await browser.evaluate('document.body.innerText.includes("owner@example.com")'), false);
  assert.ok(await browser.text('nav a[href="/profile"]'));
  const staleAdminPage = await fetch(`${origin}/users`, {
    redirect: "manual", headers: { Cookie: `${cookieName}=${session}` },
  });
  assert.equal(staleAdminPage.status, 307);
  assert.equal(staleAdminPage.headers.get("location"), "/");
  api.demoted = false;

  const feedbackPath = `/sites/${siteId}/feedback`;
  api.injectPrivate = true;
  await browser.navigate(feedbackPath);
  const adminProfile = await browser.take(profilePath);
  const queryError = await waitFor(() => browser.text('p[role="alert"]'), "public DTO rejected");
  assert.match(queryError, /Unable to connect/);
  assert.equal(await browser.evaluate('document.body.innerText.includes("Private DTO must be rejected")'), false);
  assert.equal(api.reads.filter(({ pathname }) => pathname.startsWith("/api/sites/")).at(-1)?.cookie, undefined);
  assert.equal(api.reads.filter(({ pathname }) => pathname === "/api/feedback").at(-1)?.cookie, undefined);
  await browser.evaluate("window.authTestDocument = true");
  api.injectPrivate = false;
  await browser.click('p[role="alert"] + button');
  await waitFor(() => browser.evaluate('document.body.innerText.includes("Public example")'), "public query retry");
  assert.equal(await browser.evaluate("window.authTestDocument"), true);

  api.holdAdmin = true;
  await browser.fulfill(adminProfile, 200, jwt.decode(session));
  await waitFor(() => api.releaseAdmin, "credentialed admin feedback read");
  assert.match(api.reads.filter(({ pathname }) => pathname === "/api/feedback").at(-1).cookie, new RegExp(cookieName));
  await browser.click('nav a[href="/profile"]');
  await waitFor(() => browser.evaluate('document.body.innerText.includes("Welcome, Smoke Test")'), "admin profile");

  await browser.evaluate('[...document.querySelectorAll("button")].find((button) => button.textContent.trim() === "Log out").click()');
  await browser.fulfill(await browser.take("/api/profile/csrf"), 200, {}, [
    { name: "Set-Cookie", value: "XSRF-TOKEN=smoke-csrf; Path=/; SameSite=Strict" },
  ]);
  const logout = await browser.take("/api/profile/logout");
  assert.equal(logout.request.headers["x-csrf-token"], "smoke-csrf");
  await browser.fulfill(logout, 200, { success: true }, [
    { name: "Set-Cookie", value: `${cookieName}=; Max-Age=0; Path=/; HttpOnly` },
  ]);
  await waitFor(() => browser.text('nav a[href="/login"]'), "signed-out navigation");
  await waitFor(() => browser.text("h1"), "landing after logout");

  api.releaseAdmin();
  api.holdAdmin = false;
  const ownerSession = await signIn(owner, true);
  assert.equal(await browser.text('nav a[href="/users"]'), undefined);
  await browser.click('nav a[href="/sites"]');
  const feedbackLink = `a[href="${feedbackPath}"]`;
  await waitFor(() => browser.text(feedbackLink), "public sites list for a regular user");
  assert.equal(api.reads.filter(({ pathname }) => pathname === "/api/sites").at(-1)?.cookie, undefined);
  await browser.click(feedbackLink);
  await waitFor(() => browser.evaluate('document.body.innerText.includes("Owner private example")'), "owner feedback");
  assert.equal(await browser.evaluate("window.authTestDocument"), true);
  assert.equal(await browser.evaluate('document.body.innerText.includes("Late admin private")'), false);
  assert.equal(await browser.evaluate('document.body.innerText.includes("Admin private example")'), false);

  const hasSummarize = () => browser.evaluate(
    '[...document.querySelectorAll("button")].some((button) => button.textContent.trim() === "summarize")'
  );
  assert.equal(await hasSummarize(), true);
  api.transferred = true;
  await browser.evaluate(`history.pushState(null, "", "${feedbackPath}?search=after-transfer")`);
  await browser.fulfill(await browser.take(profilePath), 200, jwt.decode(ownerSession));
  await waitFor(() => browser.evaluate('document.body.innerText.includes("Public example")'), "public feedback after ownership transfer");
  assert.equal(await hasSummarize(), false);
  assert.equal(await browser.evaluate('document.body.innerText.includes("Owner private example")'), false);
  assert.ok(await browser.text('nav a[href="/profile"]'));

  api.transferred = false;
  await browser.navigate(feedbackPath);
  await browser.fulfill(await browser.take(profilePath), 200, jwt.decode(ownerSession));
  await waitFor(() => browser.evaluate('document.body.innerText.includes("Owner private example") && document.body.innerText.includes("Verified summary example")'), "owner content before a failed verification");
  api.transferred = true;
  api.failSite = true;
  await browser.evaluate(`history.pushState(null, "", "${feedbackPath}?search=failed-verification")`);
  await browser.fulfill(await browser.take(profilePath), 200, jwt.decode(ownerSession));
  await waitFor(() => browser.text('p[role="alert"]'), "site permission verification failure");
  assert.equal(await browser.evaluate('document.body.innerText.includes("Verified summary example")'), false);
  assert.equal(await browser.evaluate('document.body.innerText.includes("Owner private example")'), false);
  assert.equal(await hasSummarize(), false);
  api.failSite = false;
  api.siteDeleted = true;
  await browser.click('p[role="alert"] + button');
  await waitFor(() => browser.evaluate('document.body.innerText.includes("Site Not Found")'), "site deleted while page is open");
  api.siteDeleted = false;
  api.transferred = false;

  const missing = await fetch(`${origin}/sites/${missingSite}/feedback`);
  assert.match(await missing.text(), /Site Not Found/);
  api.failSite = true;
  await browser.navigate(feedbackPath);
  await browser.fulfill(await browser.take(profilePath), 200, jwt.decode(ownerSession));
  await waitFor(() => browser.text('p[role="alert"]'), "recoverable site detail 500");
  await browser.evaluate("window.authTestDocument = true");
  api.failSite = false;
  await browser.click('p[role="alert"] + button');
  await waitFor(() => browser.evaluate('document.body.innerText.includes("Smoke Site")'), "site detail retry");
  assert.equal(await browser.evaluate("window.authTestDocument"), true);

  await browser.click('nav a[href="/profile"]');
  await waitFor(() => browser.evaluate('document.body.innerText.includes("Welcome, Regular Owner")'), "profile before self-deletion");
  await browser.evaluate(`
    (() => {
      const field = document.querySelector('input[placeholder*="Regular Owner"]');
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      setValue.call(field, "Regular Owner");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    })()
  `);
  await waitFor(() => browser.evaluate('[...document.querySelectorAll("button")].some((button) => button.textContent.trim() === "Delete" && !button.disabled)'), "self-deletion confirmation");
  await browser.evaluate('[...document.querySelectorAll("button")].find((button) => button.textContent.trim() === "Delete").click()');
  await waitFor(() => browser.evaluate(`location.pathname === "/" && !!document.querySelector('nav a[href="/login"]')`), "self-deletion sign-out and redirect");

  await browser.send("Network.setCookie", { url: origin, name: cookieName, value: session, httpOnly: true });
  await browser.navigate("/profile");
  const timedOut = await browser.take(profilePath);
  await waitFor(() => browser.evaluate('document.body.innerText.includes("The server is waking up.")'), "slow-server message");
  assert.equal(await browser.evaluate('location.pathname'), "/profile");
  assert.equal(await browser.evaluate('document.body.innerText.includes("smoke@example.com")'), false);
  await waitFor(() => browser.text('p[role="alert"]'), "profile timeout and recovery action", 70_000);
  await browser.fulfill(timedOut, 500, {}).catch(() => {});
  await browser.click('p[role="alert"] + button');
  const currentProfile = await browser.take(profilePath);
  const expiresSoon = Math.floor(Date.now() / 1000) + 2;
  await browser.fulfill(currentProfile, 200, { ...user, exp: expiresSoon });
  await waitFor(() => browser.evaluate('document.body.innerText.includes("Welcome, Smoke Test")'), "profile after retry");
  const expiredProfile = await browser.take(profilePath);
  await browser.send("Network.deleteCookies", { url: origin, name: cookieName });
  await browser.fulfill(expiredProfile, 401, {});
  await waitFor(() => browser.evaluate('location.pathname === "/login"'), "session expiration redirect");
});
