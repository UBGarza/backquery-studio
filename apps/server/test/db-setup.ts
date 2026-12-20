import { migrateToLatest } from "../src/db/migrate";
import { createTestDb } from "./test-db";

/** Vitest globalSetup: bring the test database up to the latest migration before any test runs. */
export default async function setup(): Promise<void> {
  const { db, close } = createTestDb();
  try {
    await migrateToLatest(db);
  } finally {
    await close();
  }
}
