import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool, type PoolConfig } from "pg";
import * as schema from "./schema";

export type Db = NodePgDatabase<typeof schema>;

export function createDb(url: string, onConnect?: PoolConfig["onConnect"]): { db: Db; close(): Promise<void> } {
  const pool = new Pool({ connectionString: url, onConnect });
  const db = drizzle(pool, { schema });
  return { db, close: () => pool.end() };
}
