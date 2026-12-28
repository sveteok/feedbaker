const connection = process.env.DATABASE_URL;
const database = connection && URL.canParse(connection) ? new URL(connection) : null;

if (
  process.env.NODE_ENV !== "test" ||
  !database ||
  database.protocol !== "postgresql:" ||
  !["127.0.0.1", "localhost"].includes(database.hostname) ||
  database.pathname !== "/feedbaker_test" ||
  database.search
) {
  throw new Error("Database tests require a disposable loopback PostgreSQL database named feedbaker_test.");
}
