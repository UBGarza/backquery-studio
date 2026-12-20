import { ProviderSchema, type QaItem, type SaveItemRequest } from "@backquery/shared";
import { desc, eq } from "drizzle-orm";
import type { Db } from "../db/client";
import { batchRows, batches, qaItems } from "../db/schema";

/** Everything the rest of the server may do with saved items. */
export interface ItemsRepo {
  list(): Promise<QaItem[]>;
  create(input: SaveItemRequest): Promise<QaItem>;
}

export type ItemRow = typeof qaItems.$inferSelect;
type NewItemRow = typeof qaItems.$inferInsert;

/**
 * DB row → API shape. The row is flat, with nullable generation columns; the API nests them
 * as `generation`, which is null unless the required ones are all present.
 * `batchName` is the batch it was saved from, if any (it lives in another table).
 */
export function toQaItem(row: ItemRow, batchName: string | null = null): QaItem {
  const { generatedQuery, provider, model, durationMs, inputTokens, outputTokens, reasoningTokens, createdAt, ...rest } = row;
  // The provider column is plain text: an unrecognized value (or none, for older records) reads as unknown.
  const parsedProvider = ProviderSchema.safeParse(provider);
  // After these three checks, TypeScript knows each one is a string or number, not null.
  const generation =
    generatedQuery !== null && model !== null && durationMs !== null
      ? {
          generatedQuery,
          provider: parsedProvider.success ? parsedProvider.data : null,
          model,
          durationMs,
          inputTokens,
          outputTokens,
          reasoningTokens,
        }
      : null;
  return { ...rest, createdAt: createdAt.toISOString(), generation, batchName };
}

/** API shape → DB row: the nested generation object becomes columns (all null when absent). */
export function toRow({ generation, ...item }: SaveItemRequest): NewItemRow {
  return {
    ...item,
    generatedQuery: generation?.generatedQuery ?? null,
    provider: generation?.provider ?? null,
    model: generation?.model ?? null,
    durationMs: generation?.durationMs ?? null,
    inputTokens: generation?.inputTokens ?? null,
    outputTokens: generation?.outputTokens ?? null,
    reasoningTokens: generation?.reasoningTokens ?? null,
  };
}

export function createItemsRepo(db: Db): ItemsRepo {
  return {
    async list() {
      // A record saved from a batch has a batch row pointing at it; the rest have none.
      const rows = await db
        .select({ item: qaItems, batchName: batches.name })
        .from(qaItems)
        .leftJoin(batchRows, eq(batchRows.itemId, qaItems.id))
        .leftJoin(batches, eq(batches.id, batchRows.batchId))
        .orderBy(desc(qaItems.createdAt), desc(qaItems.id));
      return rows.map(({ item, batchName }) => toQaItem(item, batchName));
    },

    async create(input) {
      const [row] = await db.insert(qaItems).values(toRow(input)).returning();
      if (!row) throw new Error("Insert returned no row");
      return toQaItem(row);
    },
  };
}
