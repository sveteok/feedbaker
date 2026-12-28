import { describe, it, expect, beforeAll, beforeEach } from "vitest";
import { getUsersPaginated } from "../models/users";
import { createTables, executeQuery } from "../models/db";

describe("User Repository", () => {
  beforeAll(async () => {
    await createTables();
  });

  beforeEach(async () => {
    await executeQuery(
      "TRUNCATE feedback, sites, users RESTART IDENTITY CASCADE;"
    );
  });

  it("creates a new user", async () => {
    const result = await executeQuery(
      `INSERT INTO users (provider, provider_id, email, name)
       VALUES ('github', gen_random_uuid()::text, 'user@test.com', 'Test User')
       RETURNING *;`
    );
    expect(result.rows[0].email).toBe("user@test.com");
  });

  it("lists only user DTO fields when the account has no picture or role", async () => {
    const { rows } = await executeQuery(
      `INSERT INTO users (provider, provider_id, email, name, picture, is_admin)
       VALUES ('google', 'provider-subject', 'user@test.com', 'Test User', NULL, NULL)
       RETURNING user_id;`
    );

    expect(await getUsersPaginated({})).toStrictEqual({
      users: [{ user_id: rows[0].user_id, name: "Test User", email: "user@test.com", is_admin: false }],
      totalCount: 1,
    });
  });

  it("prevents duplicate provider/provider_id", async () => {
    const providerId = crypto.randomUUID();
    await executeQuery(
      `INSERT INTO users (provider, provider_id, email, name)
       VALUES ('google', $1, 'first@test.com', 'User1');`,
      [providerId]
    );
    await expect(async () => {
      await executeQuery(
        `INSERT INTO users (provider, provider_id, email, name)
         VALUES ('google', $1, 'second@test.com', 'User2');`,
        [providerId]
      );
    }).rejects.toThrow();
  });
});
