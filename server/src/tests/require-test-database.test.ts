import { expect, it } from "vitest";

import { requireTestDatabase } from "./require-test-database";

it.each([
  "postgresql://db.example.test/feedbaker_test",
  "postgresql://127.0.0.1/feedbaker",
  "postgresql://127.0.0.1/feedbaker_test?host=db.example.test",
])("rejects unsafe database configuration %s", (DATABASE_URL) => {
  expect(() => requireTestDatabase({ DATABASE_URL, NODE_ENV: "test" }))
    .toThrow("Database tests require a disposable loopback PostgreSQL database named feedbaker_test.");
});
