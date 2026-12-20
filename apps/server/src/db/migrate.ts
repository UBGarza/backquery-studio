import { migrate } from "drizzle-orm/node-postgres/migrator";
import { join } from "node:path";
import { REPO_ROOT } from "../env";
import type { Db } from "./client";

/** The SQL migrations drizzle-kit generated (apps/server/drizzle). The Docker image copies this folder. */
export const MIGRATIONS_DIR = join(REPO_ROOT, "apps", "server", "drizzle");

/**
 * Bring the database up to the latest migration. Safe to run every time: Drizzle records which
 * migrations were applied (in the drizzle.__drizzle_migrations table) and skips them.
 */
export async function migrateToLatest(db: Db): Promise<void> {
  await migrate(db, { migrationsFolder: MIGRATIONS_DIR });
}
