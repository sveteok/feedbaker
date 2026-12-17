import express from "express";
import cookieParser from "cookie-parser";
import jwt from "jsonwebtoken";
import request from "supertest";
import { beforeAll, beforeEach, expect, it, vi } from "vitest";

import { errorHandler } from "../middleware/errorHandler";
import { createTables, executeQuery } from "../models/db";
import { createFeedbackSummarize, updateFeedback as writeFeedback } from "../models/feedback";
import { updateSite as writeSite } from "../models/sites";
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
