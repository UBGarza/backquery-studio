import { existsSync, readFileSync } from "node:fs";
import { parse } from "dotenv";
import { createDb } from "../src/db/client";
import { databaseNameOf, ENV_FILE, loadEnv } from "../src/env";
import { resolveTestDatabase } from "./test-target";

const settings = existsSync(ENV_FILE) ? parse(readFileSync(ENV_FILE)) : {};
export const TEST_DATABASE_URL = resolveTestDatabase(loadEnv({ ...settings, ...process.env }));

export function createTestDb() {
  return createDb(TEST_DATABASE_URL, async (client) => {
    const result = await client.query("SELECT current_database() AS name");
    if (result.rows[0]?.name !== databaseNameOf(TEST_DATABASE_URL)) {
      throw new Error("Refusing to run tests on an unexpected database");
    }
  });
}
