import { vi, describe, it, expect, beforeAll, beforeEach, afterEach } from "vitest";
import { OAuth2Client } from "google-auth-library";

import request from "supertest";
import jwt, { SignOptions } from "jsonwebtoken";
import app from "../testApp";
import { createTables, executeQuery } from "../models/db";

const COOKIE_NAME = "feedbaker_session";
const SECRET = "testsecret";
process.env.JWT_SECRET = SECRET;
process.env.COOKIE_NAME = COOKIE_NAME;
process.env.ADMIN_USER = "admin@example.com";
process.env.GOOGLE_CLIENT_ID = "fake-client-id";

vi.mock("google-auth-library", async () => {
  const actual = await vi.importActual<typeof import("google-auth-library")>(
    "google-auth-library"
  );

  class MockOAuth2Client {
    async verifyIdToken() {
      return {
        getPayload: () => ({
          sub: "google-sub-123",
          email: "user@example.com",
          email_verified: true,
          name: "Test User",
          picture: "http://example.com/avatar.png",
        }),
      } as unknown as LoginTicket;
    }
  }

  return { ...actual, OAuth2Client: MockOAuth2Client as unknown };
});

interface LoginTicketPayload {
  sub: string;
  email: string;
  name: string;
  picture: string;
  provider_id?: string;
}

interface LoginTicketEnvelope {
  [key: string]: unknown;
}

interface LoginTicketAttributes {
  [key: string]: unknown;
}

interface LoginTicket {
  getPayload(): LoginTicketPayload;
  getUserId(): string;
  getEnvelope(): LoginTicketEnvelope;
  getAttributes(): LoginTicketAttributes;
}

function createTestToken(
  payload: object,
  expiresIn: SignOptions["expiresIn"] = "1h"
) {
  const options: SignOptions = {
    expiresIn,
  };
  return jwt.sign(payload, SECRET, options);
}

const fakeUser = {
  sub: "google-sub-123",
  email: "user@example.com",
  name: "Test User",
  picture: "http://example.com/avatar.png",
};

let currentUserId: string;
beforeAll(async () => {
  await createTables();
  const result = await executeQuery(
    `INSERT INTO users (provider, provider_id, name, email)
     VALUES ('google', gen_random_uuid()::text, 'User', 'user@example.com')
     RETURNING user_id`
  );
  currentUserId = result.rows[0].user_id;
});

beforeEach(() => {
  vi.restoreAllMocks();
  vi.stubEnv("ADMIN_USER", "admin@example.com");
});

afterEach(() => vi.unstubAllEnvs());

function googleLogin(sub: string, email: string, verified: boolean) {
  vi.spyOn(OAuth2Client.prototype, "verifyIdToken").mockResolvedValueOnce({
    getPayload: () => ({ sub, email, email_verified: verified, name: "Test User" }),
  } as unknown as Awaited<ReturnType<OAuth2Client["verifyIdToken"]>>);
  return request(app).post("/api/auth/google").send({ credential: "mocked.jwt.token" });
}

describe("Google Auth", () => {
  it("should login successfully and set cookie", async () => {
    const res = await request(app)
      .post("/api/auth/google")
      .send({ credential: "mocked.jwt.token" })
      .expect(200);

    const cookies = res.headers["set-cookie"];
    expect(cookies?.[0]).toContain(COOKIE_NAME);
    expect(res.body.userPayload.email).toBe(fakeUser.email);
    expect(res.body.token).toBeUndefined();
  });

  it.each([undefined, "", "   "])("does not grant admin without explicit configuration", async (setting) => {
    vi.stubEnv("ADMIN_USER", setting);
    const response = await googleLogin(`unconfigured-${setting}`, "admin@example.com", true).expect(200);
    expect(response.body.userPayload.is_admin).toBe(false);
  });

  it("requires a verified email matching the configured bootstrap address", async () => {
    const unverified = await googleLogin("unverified-admin", "admin@example.com", false).expect(200);
    expect(unverified.body.userPayload.is_admin).toBe(false);
    const verified = await googleLogin("verified-admin", "admin@example.com", true).expect(200);
    expect(verified.body.userPayload.is_admin).toBe(true);

    const id = verified.body.userPayload.user_id;
    await executeQuery("UPDATE users SET is_admin = false WHERE user_id = $1", [id]);
    const demoted = await googleLogin("verified-admin", "admin@example.com", true).expect(200);
    expect(demoted.body.userPayload).toMatchObject({ user_id: id, is_admin: false });
  });

  it("preserves database role changes on Google reauthentication", async () => {
    await request(app).post("/api/auth/google").send({ credential: "mocked.jwt.token" }).expect(200);
    await executeQuery("UPDATE users SET is_admin = true WHERE provider_id = 'google-sub-123'");
    const response = await request(app).post("/api/auth/google")
      .send({ credential: "mocked.jwt.token" }).expect(200);
    expect(response.body.userPayload.is_admin).toBe(true);
  });

  it("should reject invalid google token", async () => {
    vi.spyOn(OAuth2Client.prototype, "verifyIdToken").mockRejectedValueOnce(
      new Error("Invalid Google token")
    );

    const res = await request(app)
      .post("/api/auth/google")
      .send({ credential: "invalid" })
      .expect(401);

    expect(res.body.error).toMatch(/Invalid Google token/);
  });
});

describe("JWT Auth", () => {
  it("should allow access with valid jwt cookie", async () => {
    const token = createTestToken({
      user_id: currentUserId,
      email: "user@example.com",
      name: "User",
    });

    const res = await request(app)
      .get("/api/protected")
      .set("Cookie", `${COOKIE_NAME}=${token}`)
      .expect(200);

    expect(res.body.ok).toBe(true);
    expect(res.body.user.email).toBe("user@example.com");
  });

  it("should fail with invalid jwt cookie", async () => {
    const res = await request(app)
      .get("/api/protected")
      .set("Cookie", `${COOKIE_NAME}=invalid.jwt.token`)
      .expect(401);

    expect(res.body.error).toBeDefined();
  });

  it("should reject missing cookie", async () => {
    await request(app).get("/api/protected").expect(401);
  });

  it("rejects a signed JWT without expiration or with a disallowed algorithm", async () => {
    for (const token of [
      jwt.sign({ user_id: currentUserId }, SECRET),
      jwt.sign({ user_id: currentUserId }, SECRET, { algorithm: "HS384", expiresIn: "1h" }),
    ]) {
      await request(app).get("/api/protected").set("Cookie", `${COOKIE_NAME}=${token}`).expect(401);
    }
  });

  it("should reject expired jwt cookie", async () => {
    const token = createTestToken(
      { user_id: currentUserId, email: "user@example.com" },
      "-1s" // Expired token
    );

    await request(app)
      .get("/api/protected")
      .set("Cookie", `${COOKIE_NAME}=${token}`)
      .expect(401);
  });
});
