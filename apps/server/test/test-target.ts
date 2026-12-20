import { Client } from "pg";
import type { Env } from "../src/env";

/** Used before both global migrations and each repository test pool. Never connect here. */
export function resolveTestDatabase(env: Env): string {
  if (!env.TEST_DATABASE_URL && !env.TEST_DB_NAME) {
    throw new Error("Set TEST_DB_NAME or TEST_DATABASE_URL explicitly before running database tests");
  }
  const app = new Client({ connectionString: env.DATABASE_URL }).database;
  const expected = app + "_test";
  if (!app || !/^[a-z_][a-z0-9_]{0,57}$/.test(app) ||
      (env.TEST_DB_NAME && env.TEST_DB_NAME !== expected)) {
    throw new Error("TEST_DB_NAME must be the application database name followed by _test");
  }

  const target = new URL(env.TEST_DATABASE_URL ?? env.DATABASE_URL);
  if (!env.TEST_DATABASE_URL) target.pathname = "/" + expected;
  // Compare the driver's effective database too, including any query-string overrides.
  if (!["postgres:", "postgresql:"].includes(target.protocol) || !target.hostname ||
      target.pathname !== "/" + expected || target.searchParams.has("database") ||
      target.searchParams.has("dbname") ||
      new Client({ connectionString: target.href }).database !== expected) {
    throw new Error("Unsafe TEST_DATABASE_URL: expected a separate database named after the app database with _test appended");
  }
  return target.href;
}
