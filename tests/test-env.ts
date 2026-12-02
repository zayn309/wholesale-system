import fs from "node:fs";

/**
 * The test database: same server as DATABASE_URL in .env, database name + "_test".
 * TEST_DATABASE_URL overrides it. Refuses anything not ending in "_test", so the
 * tests can never wipe the dev or shop database.
 */
export function testDatabaseUrl() {
  if (process.env.TEST_DATABASE_URL) return checked(process.env.TEST_DATABASE_URL);
  if (!process.env.DATABASE_URL && fs.existsSync(".env")) process.loadEnvFile(".env");
  const base = process.env.DATABASE_URL;
  if (!base) throw new Error("Set DATABASE_URL in .env (or TEST_DATABASE_URL) to run the database tests.");
  const url = new URL(base);
  const name = url.pathname.replace(/^\//, "");
  url.pathname = `/${name.endsWith("_test") ? name : `${name}_test`}`;
  return checked(url.toString());
}

function checked(value: string) {
  const name = new URL(value).pathname.replace(/^\//, "");
  if (!name.endsWith("_test")) throw new Error(`Refusing to run tests on database "${name}": its name must end in _test.`);
  return value;
}

/** A fixed secret for signing test sessions (never the real one). */
export const TEST_SESSION_SECRET = "test-secret-for-sessions-0123456789abcdef";
