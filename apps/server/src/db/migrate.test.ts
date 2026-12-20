import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { createTestDb } from "../../test/test-db";
import { migrateToLatest } from "./migrate";

const { db, close } = createTestDb();
afterAll(close);

describe("migrateToLatest", () => {
  it("is safe to run on a database that's already up to date", async () => {
    await migrateToLatest(db);
    await migrateToLatest(db);
    const result = await db.execute(sql`select count(*)::int as n from information_schema.columns
      where table_name = 'qa_items' and column_name = 'generated_query'`);
    expect(result.rows[0]).toEqual({ n: 1 });
  });
});
