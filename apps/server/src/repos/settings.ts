import {
  DEFAULT_MODELS,
  ProviderModelsSchema,
  ProviderSchema,
  type Provider,
  type ProviderModels,
  type UpdateSettingsRequest,
} from "@backquery/shared";
import { eq } from "drizzle-orm";
import type { Db } from "../db/client";
import { appSettings } from "../db/schema";

/** Settings stored in the database. API keys are not among them: they come from the environment. */
export type StoredSettings = { provider: Provider; model: string };

export interface SettingsRepo {
  get(): Promise<StoredSettings>;
  /** With only a provider, switches to it and brings back the model last used with it (or its default). */
  update(patch: UpdateSettingsRequest): Promise<StoredSettings>;
}

const SETTINGS_ID = 1;
const DEFAULT_PROVIDER: Provider = "openai";

/** The current settings plus the per-provider memory, as read from the row. */
type Row = StoredSettings & { models: ProviderModels };

export function createSettingsRepo(db: Db): SettingsRepo {
  async function read(): Promise<Row> {
    const [row] = await db.select().from(appSettings).where(eq(appSettings.id, SETTINGS_ID));
    if (!row) return { provider: DEFAULT_PROVIDER, model: DEFAULT_MODELS[DEFAULT_PROVIDER], models: {} };
    // Both columns are checked, not trusted: an unrecognized provider falls back to the default,
    // and an unreadable memory is treated as empty (switching then just gives the default model).
    const provider = ProviderSchema.safeParse(row.provider);
    const models = ProviderModelsSchema.safeParse(row.models);
    return {
      provider: provider.success ? provider.data : DEFAULT_PROVIDER,
      model: row.model,
      models: models.success ? models.data : {},
    };
  }

  return {
    async get() {
      const { provider, model } = await read();
      return { provider, model };
    },

    async update(patch) {
      const current = await read();
      // Remember the current model before anything changes. Rows saved before this memory existed
      // have an empty one, and this is how their model gets remembered.
      const models: ProviderModels = { ...current.models, [current.provider]: current.model };
      const provider = patch.provider ?? current.provider;
      const model = patch.model ?? models[provider] ?? DEFAULT_MODELS[provider];
      models[provider] = model;

      await db
        .insert(appSettings)
        .values({ id: SETTINGS_ID, provider, model, models })
        .onConflictDoUpdate({ target: appSettings.id, set: { provider, model, models } });
      return { provider, model };
    },
  };
}
