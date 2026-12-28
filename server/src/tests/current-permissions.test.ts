import pg from "pg";
import express from "express";
import cookieParser from "cookie-parser";
import jwt from "jsonwebtoken";
import request from "supertest";
import { beforeAll, beforeEach, expect, it, vi } from "vitest";

import { errorHandler } from "../middleware/errorHandler";
import { createTables, executeQuery } from "../models/db";
import { createFeedbackSummarize, deleteFeedback, updateFeedback as writeFeedback } from "../models/feedback";
import { updateSite as writeSite, deleteSite } from "../models/sites";
import * as users from "../models/users";
import profileRouter from "../routes/profile";
import usersRouter from "../routes/users";
import sitesRouter from "../routes/sites";
import feedbackRouter from "../routes/feedback";

const app = express();
app.use(express.json(), cookieParser());
app.use("/api/profile", profileRouter);
app.use("/api/users", usersRouter);
app.use("/api/sites", sitesRouter);
app.use("/api/feedback", feedbackRouter);
app.use(errorHandler);

const secret = "current-permissions-test";
const cookieName = "current_permissions";
let admin: string;
let owner: string;
let stranger: string;
let site: string;
let privateFeedback: string;

async function createUser(name: string, isAdmin = false) {
  const { rows } = await executeQuery(
    `INSERT INTO users (provider, provider_id, name, email, is_admin)
     VALUES ('google', gen_random_uuid()::text, $1, $2, $3) RETURNING user_id`,
    [name, `${name}@example.com`, isAdmin]
  );
  return rows[0].user_id as string;
}

function cookie(id: string, isAdmin = false) {
  return `${cookieName}=${jwt.sign({ user_id: id, is_admin: isAdmin }, secret, { expiresIn: "1h" })}`;
}

function authenticatedWrite(operation: request.Test, session: string) {
  return operation.set("Cookie", [session, "XSRF-TOKEN=csrf"]).set("x-csrf-token", "csrf");
}

beforeAll(createTables);

beforeEach(async () => {
  process.env.COOKIE_NAME = cookieName;
  process.env.JWT_SECRET = secret;
  await executeQuery("TRUNCATE users CASCADE");
  admin = await createUser("admin", true);
  owner = await createUser("owner");
  stranger = await createUser("stranger");

  const { rows } = await executeQuery(
    "INSERT INTO sites (name, owner_id) VALUES ('Current permissions', $1) RETURNING site_id",
    [owner]
  );
  site = rows[0].site_id;
  const feedback = await executeQuery(
    `INSERT INTO feedback (site_id, author, body, public)
     VALUES ($1, 'visitor', 'visible', true), ($1, 'visitor', 'private', false)
     RETURNING feedback_id, public`, [site]
  );
  privateFeedback = feedback.rows.find((row) => row.public === false).feedback_id;
});

it("uses the current admin role for profile, listing users and protected mutations with the same JWT", async () => {
  const session = cookie(admin, true);
  await request(app).get("/api/users").set("Cookie", session).expect(200);
  const profile = await request(app).get("/api/profile").set("Cookie", session).expect(200);
  expect(profile.body).toMatchObject({ is_admin: true, user_id: admin, exp: expect.any(Number) });

  await executeQuery("UPDATE users SET is_admin = false WHERE user_id = $1", [admin]);

  await request(app).get("/api/users").set("Cookie", session).expect(403);
  const demoted = await request(app).get("/api/profile").set("Cookie", session).expect(200);
  expect(demoted.body.is_admin).toBe(false);
  await authenticatedWrite(request(app).delete(`/api/users/${owner}`), session).expect(403);
  await authenticatedWrite(request(app).delete(`/api/sites/${site}`), session).expect(403);
  await authenticatedWrite(request(app).post("/api/feedback/summarize"), session).send({ site_id: site }).expect(403);
  expect(await users.findUserById(owner)).not.toBeNull();
  expect((await executeQuery("SELECT * FROM feedback_summary")).rows).toHaveLength(0);

  await executeQuery("UPDATE users SET is_admin = NULL WHERE user_id = $1", [admin]);
  const noRole = await request(app).get("/api/profile").set("Cookie", session).expect(200);
  expect(noRole.body.is_admin).toBe(false);

  const regularSession = cookie(stranger);
  await request(app).get("/api/users").set("Cookie", regularSession).expect(403);
  await executeQuery("UPDATE users SET is_admin = true WHERE user_id = $1", [stranger]);
  await request(app).get("/api/users").set("Cookie", regularSession).expect(200);
  const promoted = await request(app).get("/api/profile").set("Cookie", regularSession).expect(200);
  expect(promoted.body.is_admin).toBe(true);
});

it("rejects deleted accounts, invalid tokens and client-supplied permissions", async () => {
  const session = cookie(admin, true);
  await request(app).get("/api/profile").set("Cookie", session).expect(200);
  await executeQuery("DELETE FROM users WHERE user_id = $1", [admin]);
  await request(app).get("/api/profile").set("Cookie", session).expect(401);
  await request(app).get("/api/users").set("Cookie", session).expect(401);
  await request(app).get("/api/users").expect(401);
  await request(app).get("/api/users").set("Cookie", `${cookieName}=malformed`).expect(401);
  for (const token of [
    jwt.sign({ user_id: owner }, "another-secret", { expiresIn: "1h" }),
    jwt.sign({ user_id: owner }, secret, { expiresIn: "-1s" }),
    jwt.sign({ user_id: "invalid-id" }, secret, { expiresIn: "1h" }),
  ]) await request(app).get("/api/users").set("Cookie", `${cookieName}=${token}`).expect(401);
  await request(app).get("/api/users?is_admin=true").set("Cookie", cookie(owner, true)).expect(403);
  await authenticatedWrite(request(app).post("/api/sites"), cookie(stranger))
    .send({ name: "Current permissions", owner_id: owner, description: "Overwrite" }).expect(409);
  expect((await executeQuery("SELECT description FROM sites WHERE site_id = $1", [site])).rows[0].description).toBeNull();

  const created = await authenticatedWrite(request(app).post("/api/sites"), cookie(stranger))
    .send({ name: "New site", owner_id: owner }).expect(201);
  expect(created.body.owner_id).toBe(stranger);
});

it("uses current ownership for site edits, feedback writes and private reads", async () => {
  const previousOwner = cookie(owner);
  const updateSite = () => authenticatedWrite(request(app).put(`/api/sites/${site}`), previousOwner)
    .send({ description: "Owner update" });
  const updateFeedback = () => authenticatedWrite(request(app).put(`/api/feedback/${privateFeedback}`), previousOwner)
    .send({ comment: "Owner approval", feedback_public: false });

  await updateSite().expect(200);
  expect(await createFeedbackSummarize(site, owner)).not.toBeNull();
  await updateFeedback().expect(200);
  await request(app).get(`/api/feedback/${privateFeedback}`).set("Cookie", previousOwner).expect(200);
  await executeQuery("UPDATE sites SET owner_id = $1 WHERE site_id = $2", [stranger, site]);
  await updateSite().expect(403);
  await updateFeedback().expect(403);
  expect(await writeSite({ site_id: site, description: "Stale ownership" }, owner)).toBeNull();
  expect(await writeFeedback({ feedback_id: privateFeedback, public: true }, owner)).toBeNull();
  expect(await createFeedbackSummarize(site, owner)).toBeNull();
  await authenticatedWrite(request(app).delete(`/api/feedback/${privateFeedback}`), previousOwner).expect(403);
  await request(app).get(`/api/feedback/${privateFeedback}`).set("Cookie", previousOwner).expect(403);
  await authenticatedWrite(request(app).post("/api/feedback/summarize"), previousOwner).send({ site_id: site }).expect(403);

  const list = `/api/feedback?site_id=${site}`;
  for (const session of [previousOwner, `${cookieName}=invalid`]) {
    const response = await request(app).get(list).set("Cookie", session).expect(200);
    expect(response.body.feedback.map((item: { body: string }) => item.body)).toEqual(["visible"]);
  }
  const guest = await request(app).get(list).expect(200);
  expect(guest.body.feedback).toHaveLength(1);
  const adminSession = cookie(admin, true);
  await request(app).get(`/api/feedback/${privateFeedback}`).set("Cookie", adminSession).expect(200);
  await request(app).get(`/api/feedback/${privateFeedback}`).set("Cookie", cookie(stranger)).expect(200);
  await executeQuery("UPDATE users SET is_admin = false WHERE user_id = $1", [admin]);
  await request(app).get(`/api/feedback/${privateFeedback}`).set("Cookie", adminSession).expect(403);
  const demoted = await request(app).get(list).set("Cookie", adminSession).expect(200);
  expect(demoted.body.feedback).toHaveLength(1);
  const sites = await request(app).get("/api/sites").set("Cookie", adminSession).expect(200);
  expect(sites.body.sites[0].feedback_count).toBe(1);
});

it("fails closed if the current account cannot be loaded", async () => {
  const session = cookie(admin, true);
  const lookup = vi.spyOn(users, "findUserById").mockRejectedValue(new Error("database details"));
  try {
    const failure = await authenticatedWrite(request(app).delete(`/api/sites/${site}`), session).expect(503);
    expect(failure.body).toEqual({ error: "Unable to verify current permissions" });
    await request(app).get("/api/profile").set("Cookie", session).expect(503);
    await request(app).get(`/api/feedback?site_id=${site}`).set("Cookie", session).expect(503);
    await request(app).get(`/api/feedback?site_id=${site}`).expect(200);
    expect(lookup).toHaveBeenCalledTimes(3);
    expect((await executeQuery("SELECT * FROM sites WHERE site_id = $1", [site])).rows).toHaveLength(1);
  } finally {
    lookup.mockRestore();
  }
});

it("preserves the administrator cookie when deleting someone else and clears it on self-deletion", async () => {
  const adminSession = cookie(admin, true);
  const targetSession = cookie(owner);
  const denied = await authenticatedWrite(request(app).delete(`/api/users/${owner}`), cookie(stranger)).expect(403);
  expect(denied.headers["set-cookie"]).toBeUndefined();
  await request(app).get("/api/profile").set("Cookie", targetSession).expect(200);

  const other = await authenticatedWrite(request(app).delete(`/api/users/${owner}`), adminSession).expect(200);
  expect(other.headers["set-cookie"]).toBeUndefined();
  await request(app).get("/api/users").set("Cookie", adminSession).expect(200);
  await request(app).get("/api/profile").set("Cookie", targetSession).expect(401);
  expect((await executeQuery("SELECT * FROM sites WHERE site_id = $1", [site])).rows).toHaveLength(0);

  const self = await authenticatedWrite(request(app).delete(`/api/users/${admin}`), adminSession).expect(200);
  expect(self.headers["set-cookie"][0]).toContain(`${cookieName}=;`);
  await request(app).get("/api/profile").set("Cookie", adminSession).expect(401);
});

it("refuses sensitive writes when an actor is omitted at runtime", async () => {
  expect(await Reflect.apply(writeSite, undefined, [{ site_id: site, description: "invalid" }])).toBeNull();
  expect(await Reflect.apply(deleteSite, undefined, [site])).toBeNull();
  expect(await Reflect.apply(writeFeedback, undefined, [{ feedback_id: privateFeedback, public: true }])).toBeNull();
  expect(await Reflect.apply(deleteFeedback, undefined, [{ site_id: site, feedback_id: privateFeedback }])).toBeNull();
  expect(await Reflect.apply(users.deleteUser, undefined, [owner])).toBeNull();
  expect(await Reflect.apply(createFeedbackSummarize, undefined, [site])).toBeNull();
});

it("reports current management access alongside a public-only or empty feedback page", async () => {
  const url = `/api/feedback?site_id=${site}&include_access=true`;
  const session = cookie(owner);
  const allowed = await request(app).get(url + "&offset=99").set("Cookie", session).expect(200);
  expect(allowed.body).toEqual({ feedback: [], totalCount: 0, canManage: true });
  await executeQuery("UPDATE sites SET owner_id = $1 WHERE site_id = $2", [stranger, site]);
  const denied = await request(app).get(url).set("Cookie", session).expect(200);
  expect(denied.body.canManage).toBe(false);
  expect(denied.body.feedback.map((item: { body: string }) => item.body)).toEqual(["visible"]);
});

async function expectDeniedAfterConcurrentChange(
  change: string,
  params: string[],
  write: () => Promise<unknown>,
) {
  const changing = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await changing.connect();
  let pending: Promise<unknown> | undefined;
  try {
    await changing.query("BEGIN");
    await changing.query(change, params);
    const { rows } = await changing.query("SELECT pg_backend_pid() AS pid");
    pending = write();
    // Attach a handler immediately so a write that fails before locking cannot
    // become an unhandled rejection while the test waits for the blocked query.
    void pending.catch(() => {});
    await vi.waitFor(async () => {
      const blocked = await executeQuery(
        "SELECT pid FROM pg_stat_activity WHERE $1::integer = ANY(pg_blocking_pids(pid))",
        [rows[0].pid]
      );
      expect(blocked.rows).toHaveLength(1);
    }, { timeout: 2_000, interval: 20 });
    await changing.query("COMMIT");
    expect(await pending).toBeNull();
  } finally {
    await changing.query("ROLLBACK");
    await pending?.catch(() => {});
    await changing.end();
  }
}

it("rechecks a role change committed while a site write is waiting", async () => {
  await expectDeniedAfterConcurrentChange(
    "UPDATE users SET is_admin = false WHERE user_id = $1", [admin],
    () => writeSite({ site_id: site, description: "revoked" }, admin),
  );
  expect((await executeQuery("SELECT description FROM sites WHERE site_id = $1", [site])).rows[0].description).toBeNull();
});

it("rechecks an ownership transfer committed while a feedback write is waiting", async () => {
  await expectDeniedAfterConcurrentChange(
    "UPDATE sites SET owner_id = $1 WHERE site_id = $2", [stranger, site],
    () => writeFeedback({ feedback_id: privateFeedback, public: true }, owner),
  );
  expect((await executeQuery("SELECT public FROM feedback WHERE feedback_id = $1", [privateFeedback])).rows[0].public).toBe(false);
});
