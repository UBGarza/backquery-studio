import type { BatchDetail, BatchSummary, CreateBatchRequest, QaItem, SaveItemRequest } from "@backquery/shared";
import { and, asc, count, desc, eq, getTableColumns } from "drizzle-orm";
import type { Db } from "../db/client";
import { batchRows, batches, qaItems } from "../db/schema";
import { toQaItem, toRow } from "./items";

/** Everything the rest of the server may do with batches. */
export interface BatchesRepo {
  /** Newest first. */
  list(): Promise<BatchSummary[]>;
  /** Throws BatchNameTakenError if the name is already used (ignoring capitals). */
  create(input: CreateBatchRequest): Promise<BatchSummary>;
  /** The batch with all its rows in file order, or null if there's no such batch. */
  get(id: number): Promise<BatchDetail | null>;
  /** False if there was no such batch. The records saved from it are kept. */
  remove(id: number): Promise<boolean>;
  /**
   * Save the record for one row: the first time it's added to the collection, after that it's updated.
   * Null if the batch or row doesn't exist.
   */
  saveRow(batchId: number, position: number, input: SaveItemRequest): Promise<QaItem | null>;
}

export class BatchNameTakenError extends Error {
  constructor(name: string) {
    super(`A batch named "${name}" already exists. Choose another name.`);
    this.name = "BatchNameTakenError";
  }
}

/** Postgres reports a broken unique constraint with code 23505; drizzle may wrap the error in another. */
function isUniqueViolation(err: unknown): boolean {
  for (let e: unknown = err; typeof e === "object" && e !== null; e = "cause" in e ? e.cause : undefined) {
    if ("code" in e && e.code === "23505") return true;
  }
  return false;
}

/** Rows per INSERT: well under Postgres's limit of 65,535 parameters per statement. */
const INSERT_CHUNK = 1000;

export function createBatchesRepo(db: Db): BatchesRepo {
  async function summaries(id?: number): Promise<BatchSummary[]> {
    const rows = await db
      .select({
        id: batches.id,
        name: batches.name,
        createdAt: batches.createdAt,
        total: count(batchRows.id),
        done: count(batchRows.itemId),
      })
      .from(batches)
      .leftJoin(batchRows, eq(batchRows.batchId, batches.id))
      .where(id === undefined ? undefined : eq(batches.id, id))
      .groupBy(batches.id)
      .orderBy(desc(batches.createdAt), desc(batches.id));
    return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
  }

  return {
    list: () => summaries(),

    async create({ name, rows }) {
      let id: number;
      try {
        id = await db.transaction(async (tx) => {
          const [batch] = await tx.insert(batches).values({ name }).returning({ id: batches.id });
          if (!batch) throw new Error("Insert returned no batch");
          const values = rows.map((row, i) => ({ ...row, batchId: batch.id, position: i + 1 }));
          for (let start = 0; start < values.length; start += INSERT_CHUNK) {
            await tx.insert(batchRows).values(values.slice(start, start + INSERT_CHUNK));
          }
          return batch.id;
        });
      } catch (err) {
        if (isUniqueViolation(err)) throw new BatchNameTakenError(name);
        throw err;
      }
      const [summary] = await summaries(id);
      if (!summary) throw new Error("New batch not found");
      return summary;
    },

    async get(id) {
      const [summary] = await summaries(id);
      if (!summary) return null;
      const rows = await db
        .select({ row: batchRows, item: getTableColumns(qaItems) })
        .from(batchRows)
        .leftJoin(qaItems, eq(qaItems.id, batchRows.itemId))
        .where(eq(batchRows.batchId, id))
        .orderBy(asc(batchRows.position));
      return {
        ...summary,
        rows: rows.map(({ row, item }) => ({
          position: row.position,
          artist: row.artist,
          topic: row.topic,
          passage: row.passage,
          passageId: row.passageId,
          sourceUrl: row.sourceUrl,
          item: item === null ? null : toQaItem(item, summary.name),
        })),
      };
    },

    async remove(id) {
      const deleted = await db.delete(batches).where(eq(batches.id, id)).returning({ id: batches.id });
      return deleted.length > 0;
    },

    async saveRow(batchId, position, input) {
      return db.transaction(async (tx) => {
        const [row] = await tx
          .select({
            id: batchRows.id,
            itemId: batchRows.itemId,
            batchName: batches.name,
            passageId: batchRows.passageId,
            sourceUrl: batchRows.sourceUrl,
          })
          .from(batchRows)
          .innerJoin(batches, eq(batches.id, batchRows.batchId))
          .where(and(eq(batchRows.batchId, batchId), eq(batchRows.position, position)))
          .for("update", { of: batchRows });
        if (!row) return null;
        // The record keeps the row's IDs itself, so they survive the batch being deleted.
        const values = { ...toRow(input), passageId: row.passageId, sourceUrl: row.sourceUrl };

        if (row.itemId !== null) {
          const [updated] = await tx.update(qaItems).set(values).where(eq(qaItems.id, row.itemId)).returning();
          if (updated) return toQaItem(updated, row.batchName);
        }
        const [created] = await tx.insert(qaItems).values(values).returning();
        if (!created) throw new Error("Insert returned no row");
        await tx.update(batchRows).set({ itemId: created.id }).where(eq(batchRows.id, row.id));
        return toQaItem(created, row.batchName);
      });
    },
  };
}
