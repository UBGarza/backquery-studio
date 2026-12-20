import { z } from "zod";

/** Maximum lengths, in characters. Shared so the UI can show the same limits the server enforces. */
export const LIMITS = {
  artist: 200,
  topic: 200,
  passage: 10000,
  query: 1000,
  batchName: 100,
  /** A batch row's optional ID from the spreadsheet: any format (a number, a code, a GUID). */
  passageId: 200,
  /** A batch row's optional source: usually a URL, but any text is accepted. */
  sourceUrl: 2000,
  /** Rows in one uploaded batch. */
  batchRows: 2000,
} as const;

/** A required text field: surrounding whitespace is trimmed first, so "   " counts as empty. */
const requiredText = (max: number) => z.string().trim().min(1, "Required").max(max);

/** An optional text field: trimmed, and blank or missing becomes null. */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => (value === undefined || value === null || value === "" ? null : value));

// ---- The three fields the user types in ----

export const QaInputSchema = z.object({
  artist: requiredText(LIMITS.artist),
  topic: requiredText(LIMITS.topic),
  passage: requiredText(LIMITS.passage),
});
export type QaInput = z.infer<typeof QaInputSchema>;

// ---- Generating a query ----

export const GenerateRequestSchema = QaInputSchema;
export type GenerateRequest = z.infer<typeof GenerateRequestSchema>;

// ---- Model providers ----

/** The model APIs the app can call. The provider is chosen in Settings; each has its own key on the server. */
export const PROVIDERS = ["openai", "anthropic"] as const;
export const ProviderSchema = z.enum(PROVIDERS);
export type Provider = z.infer<typeof ProviderSchema>;

export const PROVIDER_LABELS: Record<Provider, string> = { openai: "OpenAI", anthropic: "Anthropic" };

/** The environment variable that holds each provider's key, in .env. */
export const API_KEY_VARS: Record<Provider, string> = { openai: "OPENAI_API_KEY", anthropic: "ANTHROPIC_API_KEY" };

/** A token count, or null when the provider didn't report it. */
const tokenCount = z.int().nonnegative().nullable();

/** Everything useful we learn from one OpenAI call, for display under the generated question. */
export const GenerationDetailsSchema = z.object({
  provider: ProviderSchema,
  /** The exact model version that answered (can be more specific than the name chosen in Settings). */
  model: z.string(),
  /** Wall-clock time for the OpenAI call, measured by our server. */
  durationMs: z.int().nonnegative(),
  inputTokens: tokenCount,
  outputTokens: tokenCount,
  /** Hidden "thinking" tokens: billed as output, never shown. */
  reasoningTokens: tokenCount,
  /** Input tokens served from OpenAI's prompt cache (billed at a discount). */
  cachedTokens: tokenCount,
  /** "stop" is normal; "length" means the answer was cut off; "content_filter" means it was blocked.
   *  Each provider's own values are translated to these where they mean the same thing. */
  finishReason: z.string().nullable(),
});
export type GenerationDetails = z.infer<typeof GenerationDetailsSchema>;

export const GenerateResponseSchema = z.object({ query: z.string(), details: GenerationDetailsSchema });
export type GenerateResponse = z.infer<typeof GenerateResponseSchema>;

/**
 * Saved with a record: where its question came from. generatedQuery is the model's original
 * wording, so comparing it with the saved query shows whether it was edited.
 */
export const GenerationRecordSchema = z.object({
  generatedQuery: z.string().max(LIMITS.query),
  /** Null for records saved before the provider was recorded. */
  provider: ProviderSchema.nullable(),
  model: z.string().min(1).max(200),
  durationMs: z.int().nonnegative(),
  inputTokens: tokenCount,
  outputTokens: tokenCount,
  reasoningTokens: tokenCount,
});
export type GenerationRecord = z.infer<typeof GenerationRecordSchema>;

// ---- Saving and listing the collection ----

export const SaveItemRequestSchema = QaInputSchema.extend({
  query: requiredText(LIMITS.query),
  /** Optional when sending; always present (possibly null) after parsing. */
  generation: GenerationRecordSchema.nullable().default(null),
});
export type SaveItemRequest = z.infer<typeof SaveItemRequestSchema>;

export const QaItemSchema = SaveItemRequestSchema.extend({
  id: z.int().positive(),
  createdAt: z.iso.datetime(),
  /** The batch this record was saved from, or null if it was saved in Studio mode (or its batch was deleted). */
  batchName: z.string().nullable().default(null),
  /** The passage_id and source_url of the batch row it was saved from, if that row had them. */
  passageId: z.string().nullable().default(null),
  sourceUrl: z.string().nullable().default(null),
});
export type QaItem = z.infer<typeof QaItemSchema>;

// ---- Batches: rows uploaded from a CSV, worked through one at a time ----

/**
 * One row of an uploaded CSV: the three fields, plus the optional passage_id and source_url columns
 * ML datasets often carry. Those two are stored and exported, but never shown or sent to the model.
 */
export const BatchRowInputSchema = QaInputSchema.extend({
  passageId: optionalText(LIMITS.passageId),
  sourceUrl: optionalText(LIMITS.sourceUrl),
});
export type BatchRowInput = z.infer<typeof BatchRowInputSchema>;

/** Upload a batch: its name and the rows from the CSV, in file order. Unknown fields are rejected. */
export const CreateBatchRequestSchema = z.strictObject({
  name: requiredText(LIMITS.batchName),
  rows: z.array(BatchRowInputSchema).min(1, "The batch has no rows").max(LIMITS.batchRows),
});
export type CreateBatchRequest = z.infer<typeof CreateBatchRequestSchema>;

/** One batch in the batch list. `done` counts rows that have a saved record. */
export const BatchSummarySchema = z.object({
  id: z.int().positive(),
  name: z.string(),
  createdAt: z.iso.datetime(),
  total: z.int().nonnegative(),
  done: z.int().nonnegative(),
});
export type BatchSummary = z.infer<typeof BatchSummarySchema>;

/**
 * One row of a batch: the fields as uploaded, its place in the file (1 = first data row),
 * and the record saved from it, or null while it's unfinished.
 */
export const BatchRowSchema = QaInputSchema.extend({
  passageId: z.string().nullable().default(null),
  sourceUrl: z.string().nullable().default(null),
  position: z.int().positive(),
  item: QaItemSchema.nullable(),
});
export type BatchRow = z.infer<typeof BatchRowSchema>;

export const BatchDetailSchema = BatchSummarySchema.extend({ rows: z.array(BatchRowSchema) });
export type BatchDetail = z.infer<typeof BatchDetailSchema>;

// ---- Settings ----

/** What the browser is allowed to know about settings. Note: no API key, only whether one exists. */
export const SettingsStatusSchema = z.object({
  provider: ProviderSchema,
  model: z.string(),
  /** One flag per provider (a record keyed by an enum requires every key). */
  hasApiKey: z.record(ProviderSchema, z.boolean()),
  /** The name of the database the server is using (DB_NAME in .env), shown in Settings. Never the user or password. */
  database: z.string(),
});
export type SettingsStatus = z.infer<typeof SettingsStatusSchema>;

/**
 * The browser may change only the provider and the model. Without a provider, the current one is kept.
 * strictObject rejects unknown fields, so an attempt to send an apiKey fails validation:
 * keys come only from the server's environment (OPENAI_API_KEY, ANTHROPIC_API_KEY).
 */
export const UpdateSettingsRequestSchema = z
  .strictObject({
    /** Alone, it switches provider and brings back the model last used with it (or its default). */
    provider: ProviderSchema.optional(),
    /** Alone, it sets the model for the current provider. */
    model: z.string().trim().min(1).optional(),
  })
  .refine((r) => r.provider !== undefined || r.model !== undefined, {
    message: "Send a provider or a model (or both).",
  });

/** The last model used with each provider. Partial: a provider that was never used has no entry. */
export const ProviderModelsSchema = z.partialRecord(ProviderSchema, z.string().min(1));
export type ProviderModels = z.infer<typeof ProviderModelsSchema>;
export type UpdateSettingsRequest = z.infer<typeof UpdateSettingsRequestSchema>;

// ---- Errors ----

/** Every error response from the server has this shape. */
export const ApiErrorSchema = z.object({ error: z.string() });
export type ApiError = z.infer<typeof ApiErrorSchema>;

// ---- Model suggestions for the Settings UI ----

// Suggestions only: the Settings model field accepts any model name. The first one is each provider's default.
// OpenAI: verified 2026-12-07 against https://developers.openai.com/api/docs/pricing and the live /v1/models list.
// Anthropic: the current Claude models (2026-12), most capable first. IDs are used exactly as written, with no date suffix.
export const MODEL_SUGGESTIONS: Record<Provider, readonly string[]> = {
  openai: ["gpt-5.6-luna", "gpt-5.6-sol", "gpt-6.2-astra", "gpt-5-mini"],
  anthropic: ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"],
};

/** The model used for a provider until another is chosen. */
export const DEFAULT_MODELS: Record<Provider, string> = { openai: "gpt-5.6-luna", anthropic: "claude-opus-5-5" };
