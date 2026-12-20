import { DEFAULT_MODELS } from "@backquery/shared";
import { sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createTestDb } from "../../test/test-db";
import { createSettingsRepo } from "./settings";

const { db, close } = createTestDb();
const settings = createSettingsRepo(db);

beforeEach(async () => {
  await db.execute(sql`TRUNCATE app_settings`);
});
afterAll(close);

describe("SettingsRepo", () => {
  it("get returns OpenAI and its default model when nothing is saved", async () => {
    expect(await settings.get()).toEqual({ provider: "openai", model: DEFAULT_MODELS.openai });
  });

  it("update saves the model", async () => {
    expect(await settings.update({ model: "m2" })).toEqual({ provider: "openai", model: "m2" });
    expect(await settings.get()).toEqual({ provider: "openai", model: "m2" });
  });

  it("a second update replaces the first", async () => {
    await settings.update({ model: "m2" });
    await settings.update({ model: "m3" });
    expect(await settings.get()).toEqual({ provider: "openai", model: "m3" });
  });

  it("saves the provider with the model", async () => {
    await settings.update({ provider: "anthropic", model: "claude-opus-5-5" });
    expect(await settings.get()).toEqual({ provider: "anthropic", model: "claude-opus-5-5" });
  });

  it("a model-only update keeps the current provider", async () => {
    await settings.update({ provider: "anthropic", model: "claude-opus-5-5" });
    await settings.update({ model: "claude-haiku-5-5" });
    expect(await settings.get()).toEqual({ provider: "anthropic", model: "claude-haiku-5-5" });
  });

  it("a provider used for the first time gets its default model", async () => {
    expect(await settings.update({ provider: "anthropic" })).toEqual({ provider: "anthropic", model: DEFAULT_MODELS.anthropic });
  });

  it("switching provider brings back the model last used with it", async () => {
    await settings.update({ model: "gpt-5.6-sol" });
    await settings.update({ provider: "anthropic" });
    await settings.update({ model: "claude-haiku-5-5" });

    expect(await settings.update({ provider: "openai" })).toEqual({ provider: "openai", model: "gpt-5.6-sol" });
    expect(await settings.update({ provider: "anthropic" })).toEqual({ provider: "anthropic", model: "claude-haiku-5-5" });
  });

  it("remembers a model saved before this memory existed", async () => {
    await db.execute(sql`INSERT INTO app_settings (id, provider, model) VALUES (1, 'openai', 'gpt-5.6-sol')`);
    await settings.update({ provider: "anthropic" });
    expect(await settings.update({ provider: "openai" })).toEqual({ provider: "openai", model: "gpt-5.6-sol" });
  });

  it("ignores a memory it can't read, and falls back to the default model", async () => {
    await db.execute(sql`INSERT INTO app_settings (id, provider, model, models) VALUES (1, 'openai', 'm', '{"anthropic": 42}')`);
    expect(await settings.update({ provider: "anthropic" })).toEqual({ provider: "anthropic", model: DEFAULT_MODELS.anthropic });
  });

  it("reads an unrecognized stored provider as OpenAI", async () => {
    await db.execute(sql`INSERT INTO app_settings (id, provider, model) VALUES (1, 'acme', 'm')`);
    expect(await settings.get()).toEqual({ provider: "openai", model: "m" });
  });
});
