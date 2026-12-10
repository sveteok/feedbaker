import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import jwt from "jsonwebtoken";

// Build with NEXT_PUBLIC_ORIGIN=http://127.0.0.1:3300 and
// NEXT_PUBLIC_GOOGLE_CLIENT_ID=smoke-test.apps.googleusercontent.com.
// Run CHROME_BIN=/path/to/chrome node --test client/tests/auth-cold-start.test.mjs.
const origin = "http://127.0.0.1:3300";
const secret = "local-auth-smoke-test";
const cookieName = "auth_smoke";
const user = {
  user_id: "929bbd36-e21e-4dae-aa83-b57bc58a864c",
  name: "Smoke Test",
  email: "smoke@example.com",
  is_admin: true,
};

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
    "--no-default-browser-check",
    "--remote-debugging-port=0",
    `--user-data-dir=${directory}`,
    "about:blank",
  ], { stdio: "ignore" });
  t.after(async () => {
    if (chrome.exitCode === null && chrome.signalCode === null) {
      chrome.kill();
      await once(chrome, "exit");
    }
    await rm(directory, { recursive: true, force: true });
  });

  const port = await waitFor(async () => {
    const file = await readFile(join(directory, "DevToolsActivePort"), "utf8").catch(() => "");
    return file.split("\n")[0];
  }, "Chrome DevTools port");
  const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then((res) => res.json());
  const socket = new WebSocket(targets.find(({ type }) => type === "page").webSocketDebuggerUrl);
  await once(socket, "open");
  t.after(() => socket.close());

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
      { urlPattern: `${origin}/api/*` },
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

test("public rendering and protected session states against an isolated API", { timeout: 125_000 }, async (t) => {
  assert.ok(process.env.CHROME_BIN, "Set CHROME_BIN to a Chromium or Chrome executable.");
  const next = spawn(process.execPath, [
    new URL("../node_modules/next/dist/bin/next", import.meta.url).pathname,
    "start", "-H", "127.0.0.1", "-p", "3300",
  ], {
    cwd: new URL("..", import.meta.url),
    env: { ...process.env, HOSTNAME: "127.0.0.1", COOKIE_NAME: cookieName, JWT_SECRET: secret },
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
    headers: { Cookie: `${cookieName}=${ordinaryUser}` },
  });
  assert.equal(users.status, 307);
  assert.equal(users.headers.get("location"), "/");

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
  await browser.fulfill(await browser.take(profilePath), 500, {});
  await waitFor(() => browser.text("nav button"), "navigation retry after HTTP 500");
  await browser.click("nav button");
  await browser.fulfill(await browser.take(profilePath), 401, {});
  await waitFor(() => browser.text('nav a[href="/login"]'), "recovery after a failed profile request");

  await browser.navigate("/login");
  const staleProfile = await browser.take(profilePath);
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
  const session = jwt.sign(user, secret, { expiresIn: "5m" });
  await browser.fulfill(login, 200, { message: "Authenticated", userPayload: user }, [
    { name: "Set-Cookie", value: `${cookieName}=${session}; Path=/; HttpOnly; SameSite=Lax` },
  ]);
  const refreshed = await browser.take(profilePath);
  // The pending pre-login response may already have been canceled by Chromium.
  await browser.fulfill(staleProfile, 401, {}).catch(() => {});
  await browser.fulfill(refreshed, 200, jwt.decode(session));
  await waitFor(() => browser.text('nav a[href="/profile"]'), "signed-in navigation");
  await waitFor(() => browser.text('nav a[href="/users"]'), "admin navigation");
  await waitFor(() => browser.evaluate('document.body.innerText.includes("Welcome, Smoke Test")'), "signed-in profile");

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
