import { QaItemSchema } from "@backquery/shared";
import { sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { makeGenerationRecord, makeBatchRow, makeQaInput } from "../../test/factories";
import { createTestDb } from "../../test/test-db";
import { createBatchesRepo } from "./batches";
import { createItemsRepo } from "./items";

const { db, close } = createTestDb();
const items = createItemsRepo(db);

beforeEach(async () => {
  await db.execute(sql`TRUNCATE qa_items, batches RESTART IDENTITY CASCADE`);
});
afterAll(close);

const record = { ...makeQaInput(), query: "When was Homogenic released?", generation: null };

describe("ItemsRepo", () => {
  it("create returns the record with a numeric id and an ISO createdAt", async () => {
    const saved = await items.create(record);
    expect(saved).toMatchObject(record);
    expect(typeof saved.id).toBe("number");
    expect(QaItemSchema.safeParse(saved).success).toBe(true);
  });

  it("list returns the newest record first", async () => {
    const a = await items.create({ ...record, query: "A?" });
    const b = await items.create({ ...record, query: "B?" });
    expect((await items.list()).map((i) => i.id)).toEqual([b.id, a.id]);
  });

  it("stores and returns where the question came from", async () => {
    const generation = makeGenerationRecord({ reasoningTokens: null });
    await items.create({ ...record, generation });
    const [first] = await items.list();
    expect(first?.generation).toEqual(generation);
  });

  it("reads an unrecognized stored provider as unknown (null)", async () => {
    await items.create({ ...record, generation: makeGenerationRecord() });
    await db.execute(sql`UPDATE qa_items SET provider = 'acme'`);
    const [first] = await items.list();
    expect(first?.generation?.provider).toBeNull();
  });

  it("names the batch a record was saved from, and null for one saved from the form", async () => {
    const batches = createBatchesRepo(db);
    const { id } = await batches.create({ name: "Lote 1", rows: [makeBatchRow()] });
    await batches.saveRow(id, 1, { ...record, query: "From the batch?" });
    expect((await items.create(record)).batchName).toBeNull();

    expect((await items.list()).map((i) => [i.query, i.batchName])).toEqual([
      [record.query, null],
      ["From the batch?", "Lote 1"],
    ]);
  });

  it("forgets the batch name once the batch is deleted, but keeps the row's passage_id and source_url", async () => {
    const batches = createBatchesRepo(db);
    const ids = { passageId: "4f1c9a2e-0b7d-4c3e-9a51-2d6f8e7b1c00", sourceUrl: "https://example.com/a" };
    const { id } = await batches.create({ name: "Lote 1", rows: [makeBatchRow(ids)] });
    await batches.saveRow(id, 1, record);
    await batches.remove(id);
    expect(await items.list()).toEqual([expect.objectContaining({ batchName: null, ...ids })]);
  });

  it("a record saved in Studio mode has no passage_id or source_url", async () => {
    await items.create(record);
    expect(await items.list()).toEqual([expect.objectContaining({ passageId: null, sourceUrl: null })]);
  });

  it("returns generation: null for a record saved without details", async () => {
    await items.create(record);
    const [first] = await items.list();
    expect(first?.generation).toBeNull();
  });

  it("round-trips non-ASCII text, commas, quotes, and newlines exactly", async () => {
    const tricky = { ...record, artist: "Björk", passage: 'a, "quoted"\nline' };
    await items.create(tricky);
    const [first] = await items.list();
    expect(first?.artist).toBe("Björk");
    expect(first?.passage).toBe('a, "quoted"\nline');
  });
});
