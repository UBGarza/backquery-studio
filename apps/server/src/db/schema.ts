import { sql } from "drizzle-orm";
import { index, integer, jsonb, pgTable, text, timestamp, unique, uniqueIndex } from "drizzle-orm/pg-core";

/** One saved record in the collection. */
export const qaItems = pgTable("qa_items", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  artist: text("artist").notNull(),
  topic: text("topic").notNull(),
  passage: text("passage").notNull(),
  query: text("query").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),

  // Where the question came from. All nullable: records saved before this existed have none.
  /** The model's original wording, before any edit. */
  generatedQuery: text("generated_query"),
  /** "openai" or "anthropic". Text rather than a database enum: the app validates it when reading. */
  provider: text("provider"),
  model: text("model"),
  durationMs: integer("duration_ms"),
  inputTokens: integer("input_tokens"),
  outputTokens: integer("output_tokens"),
  reasoningTokens: integer("reasoning_tokens"),
  /** Copied from the batch row the record was saved from, so they stay if the batch is deleted. */
  passageId: text("passage_id"),
  sourceUrl: text("source_url"),
});

/** A named set of rows uploaded from a CSV. Names are unique, ignoring capitals ("Lote 1" = "lote 1"). */
export const batches = pgTable(
  "batches",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    name: text("name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("batches_name_lower_unique").on(sql`lower(${t.name})`)],
);

/**
 * One CSV row of a batch, as uploaded. item_id points at the record saved from it (null until then).
 * Deleting a batch deletes its rows but keeps the saved records; deleting a record makes its row unfinished.
 */
export const batchRows = pgTable(
  "batch_rows",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    batchId: integer("batch_id")
      .notNull()
      .references(() => batches.id, { onDelete: "cascade" }),
    /** Place in the file: 1 is the first row after the header. */
    position: integer("position").notNull(),
    artist: text("artist").notNull(),
    topic: text("topic").notNull(),
    passage: text("passage").notNull(),
    /** Optional, from the CSV's passage_id and source_url columns: any text, kept as uploaded. */
    passageId: text("passage_id"),
    sourceUrl: text("source_url"),
    itemId: integer("item_id").references(() => qaItems.id, { onDelete: "set null" }),
  },
  (t) => [unique("batch_rows_batch_position_unique").on(t.batchId, t.position), index("batch_rows_item_id_idx").on(t.itemId)],
);

/** App settings. Always a single row, with id = 1. (API keys are NOT here: they come from the environment.) */
export const appSettings = pgTable("app_settings", {
  id: integer("id").primaryKey(),
  /** Which provider Generate calls. Existing rows become "openai", the only provider before this column. */
  provider: text("provider").notNull().default("openai"),
  model: text("model").notNull(),
  /** The last model used with each provider, e.g. {"openai": "gpt-5.6-sol"}, so switching back brings it back.
   *  Read through ProviderModelsSchema: it's JSON, so it's checked rather than trusted. */
  models: jsonb("models").notNull().default({}),
});
