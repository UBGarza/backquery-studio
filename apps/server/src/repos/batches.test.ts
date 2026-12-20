import { BatchDetailSchema, BatchSummarySchema } from "@backquery/shared";
import { sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { makeBatchRow, makeGenerationRecord } from "../../test/factories";
import { createTestDb } from "../../test/test-db";
import { BatchNameTakenError, createBatchesRepo } from "./batches";
import { createItemsRepo } from "./items";

const { db, close } = createTestDb();
const batches = createBatchesRepo(db);
const items = createItemsRepo(db);

beforeEach(async () => {
  await db.execute(sql`TRUNCATE batches, batch_rows, qa_items RESTART IDENTITY CASCADE`);
});
afterAll(close);

const firstRow = makeBatchRow({ artist: "Rosalía", topic: "Motomami", passage: "Motomami salió en 2022." });
const rows = [
  firstRow,
  makeBatchRow({ artist: "Björk", topic: "Homogenic", passage: "Homogenic, 1997." }),
  makeBatchRow({ artist: "Shakira", topic: "Pies descalzos", passage: "Pies descalzos, 1995." }),
];
const saved = (query: string) => ({ artist: firstRow.artist, topic: firstRow.topic, passage: firstRow.passage, query, generation: null });

describe("BatchesRepo", () => {
  it("create stores the rows in file order and returns a summary", async () => {
    const summary = await batches.create({ name: "Lote 1", rows });
    expect(BatchSummarySchema.parse(summary)).toMatchObject({ name: "Lote 1", total: 3, done: 0 });

    const detail = await batches.get(summary.id);
    expect(BatchDetailSchema.safeParse(detail).success).toBe(true);
    expect(detail?.rows.map((r) => [r.position, r.artist, r.item])).toEqual([
      [1, "Rosalía", null],
      [2, "Björk", null],
      [3, "Shakira", null],
    ]);
  });

  it("keeps each row's passage_id and source_url; the record saved from the row carries them", async () => {
    const tagged = { ...firstRow, passageId: "4f1c9a2e-0b7d-4c3e-9a51-2d6f8e7b1c00", sourceUrl: "https://example.com/rosalia" };
    const ids = { passageId: tagged.passageId, sourceUrl: tagged.sourceUrl };
    const { id } = await batches.create({ name: "Lote 1", rows: [tagged, rows[1] ?? firstRow] });

    const before = await batches.get(id);
    expect(before?.rows.map((r) => [r.passageId, r.sourceUrl])).toEqual([[ids.passageId, ids.sourceUrl], [null, null]]);

    expect(await batches.saveRow(id, 1, saved("¿Cuándo salió Motomami?"))).toMatchObject(ids);
    expect((await batches.get(id))?.rows[0]?.item).toMatchObject(ids);
    expect(await items.list()).toEqual([expect.objectContaining({ batchName: "Lote 1", ...ids })]);
  });

  it("refuses a name that's already used, ignoring capitals", async () => {
    await batches.create({ name: "Lote 1", rows });
    await expect(batches.create({ name: "LOTE 1", rows })).rejects.toBeInstanceOf(BatchNameTakenError);
    expect(await batches.list()).toHaveLength(1);
  });

  it("list shows the newest batch first, with how many rows are done", async () => {
    const a = await batches.create({ name: "A", rows });
    const b = await batches.create({ name: "B", rows: rows.slice(0, 1) });
    await batches.saveRow(a.id, 2, saved("Q?"));
    expect((await batches.list()).map((s) => [s.name, s.total, s.done])).toEqual([
      ["B", 1, 0],
      ["A", 3, 1],
    ]);
    expect(b.total).toBe(1);
  });

  it("get returns null for a batch that doesn't exist", async () => {
    expect(await batches.get(999)).toBeNull();
  });

  it("saveRow saves a normal record and links it to the row", async () => {
    const { id } = await batches.create({ name: "Lote", rows });
    const generation = makeGenerationRecord();
    const item = await batches.saveRow(id, 1, { ...saved("¿Cuándo salió Motomami?"), generation });

    expect(item?.query).toBe("¿Cuándo salió Motomami?");
    expect(item?.batchName).toBe("Lote");
    expect(await items.list()).toEqual([item]);
    const detail = await batches.get(id);
    expect(detail?.rows[0]?.item).toEqual(item);
    expect(detail?.done).toBe(1);
  });

  it("saving the same row again updates its record instead of adding another", async () => {
    const { id } = await batches.create({ name: "Lote", rows });
    const first = await batches.saveRow(id, 1, saved("First?"));
    const second = await batches.saveRow(id, 1, saved("Second?"));

    expect(second?.id).toBe(first?.id);
    expect((await items.list()).map((i) => i.query)).toEqual(["Second?"]);
  });

  it("keeps the uploaded fields when the saved record was edited", async () => {
    const { id } = await batches.create({ name: "Lote", rows });
    await batches.saveRow(id, 1, { ...saved("Q?"), artist: "ROSALÍA" });
    const row = (await batches.get(id))?.rows[0];
    expect(row?.artist).toBe("Rosalía");
    expect(row?.item?.artist).toBe("ROSALÍA");
  });

  it("saveRow returns null for a row or batch that doesn't exist", async () => {
    const { id } = await batches.create({ name: "Lote", rows });
    expect(await batches.saveRow(id, 99, saved("Q?"))).toBeNull();
    expect(await batches.saveRow(999, 1, saved("Q?"))).toBeNull();
    expect(await items.list()).toEqual([]);
  });

  it("remove deletes the batch and its rows but keeps the saved records", async () => {
    const { id } = await batches.create({ name: "Lote", rows });
    await batches.saveRow(id, 1, saved("Q?"));
    expect(await batches.remove(id)).toBe(true);
    expect(await batches.get(id)).toBeNull();
    expect(await items.list()).toHaveLength(1);
    expect(await batches.remove(id)).toBe(false);
  });

  it("stores a batch at the row limit", async () => {
    const many = Array.from({ length: 2000 }, (_, i) => makeBatchRow({ topic: `T${i + 1}` }));
    const { id, total } = await batches.create({ name: "Big", rows: many });
    expect(total).toBe(2000);
    expect((await batches.get(id))?.rows.at(-1)).toMatchObject({ position: 2000, topic: "T2000" });
  });
});
