import { DEFAULT_MODELS, type BatchRowInput, type BatchSummary, type ProviderModels, type QaInput, type QaItem } from "@backquery/shared";
import type { QueryGenerator } from "../src/llm/generator";
import { makeGenerationResult } from "./factories";
import { BatchNameTakenError, type BatchesRepo } from "../src/repos/batches";
import type { ItemsRepo } from "../src/repos/items";
import type { SettingsRepo, StoredSettings } from "../src/repos/settings";

/** In-memory ItemsRepo. TypeScript checks it has exactly the methods the real one has. */
export function createFakeItemsRepo(): ItemsRepo {
  const items: QaItem[] = [];
  return {
    async list() {
      return [...items].reverse();
    },
    async create(input) {
      const item: QaItem = { ...input, id: items.length + 1, createdAt: new Date().toISOString(), batchName: null, passageId: null, sourceUrl: null };
      items.push(item);
      return item;
    },
  };
}

/** In-memory BatchesRepo. Saved records stay with their row (they don't appear in a fake ItemsRepo). */
export function createFakeBatchesRepo(): BatchesRepo {
  type Stored = { summary: Omit<BatchSummary, "done" | "total">; rows: Array<BatchRowInput & { position: number; item: QaItem | null }> };
  const stored: Stored[] = [];
  let nextItemId = 1;
  const summarize = ({ summary, rows }: Stored): BatchSummary => ({
    ...summary,
    total: rows.length,
    done: rows.filter((r) => r.item !== null).length,
  });
  return {
    async list() {
      return [...stored].reverse().map(summarize);
    },
    async create({ name, rows }) {
      if (stored.some((b) => b.summary.name.toLowerCase() === name.toLowerCase())) throw new BatchNameTakenError(name);
      const batch: Stored = {
        summary: { id: stored.length + 1, name, createdAt: new Date().toISOString() },
        rows: rows.map((row, i) => ({ ...row, position: i + 1, item: null })),
      };
      stored.push(batch);
      return summarize(batch);
    },
    async get(id) {
      const batch = stored.find((b) => b.summary.id === id);
      return batch ? { ...summarize(batch), rows: batch.rows.map((r) => ({ ...r })) } : null;
    },
    async remove(id) {
      const index = stored.findIndex((b) => b.summary.id === id);
      if (index === -1) return false;
      stored.splice(index, 1);
      return true;
    },
    async saveRow(batchId, position, input) {
      const batch = stored.find((b) => b.summary.id === batchId);
      const row = batch?.rows.find((r) => r.position === position);
      if (!batch || !row) return null;
      const id = row.item?.id ?? nextItemId++;
      const createdAt = row.item?.createdAt ?? new Date().toISOString();
      row.item = { ...input, id, createdAt, batchName: batch.summary.name, passageId: row.passageId, sourceUrl: row.sourceUrl };
      return row.item;
    },
  };
}

/** In-memory SettingsRepo, optionally starting from some saved settings. Remembers a model per provider, like the real one. */
export function createFakeSettingsRepo(initial?: Partial<StoredSettings>): SettingsRepo {
  let current: StoredSettings = { provider: "openai", model: DEFAULT_MODELS.openai, ...initial };
  const models: ProviderModels = {};
  return {
    async get() {
      return current;
    },
    async update(patch) {
      models[current.provider] = current.model;
      const provider = patch.provider ?? current.provider;
      const model = patch.model ?? models[provider] ?? DEFAULT_MODELS[provider];
      models[provider] = model;
      current = { provider, model };
      return current;
    },
  };
}

type GenerateArgs = Parameters<QueryGenerator["generate"]>;

/**
 * A QueryGenerator that never calls OpenAI. It records every call so tests can check
 * what the route passed in, and returns a fixed question unless given another implementation.
 */
export function createFakeGenerator(
  impl: QueryGenerator["generate"] = async () => makeGenerationResult(),
): QueryGenerator & { calls: Array<{ input: GenerateArgs[0]; opts: GenerateArgs[1] }> } {
  const calls: Array<{ input: GenerateArgs[0]; opts: GenerateArgs[1] }> = [];
  return {
    calls,
    async generate(input, opts) {
      calls.push({ input, opts });
      return impl(input, opts);
    },
  };
}
