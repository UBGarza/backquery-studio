import { describe, expect, it } from "vitest";
import { DEFAULT_MODELS, MODEL_SUGGESTIONS, PROVIDERS, SettingsStatusSchema } from "./schemas";

describe("providers", () => {
  it("has a default model for every provider, listed first among its suggestions", () => {
    for (const provider of PROVIDERS) {
      expect(MODEL_SUGGESTIONS[provider][0]).toBe(DEFAULT_MODELS[provider]);
    }
  });

  it("settings status reports a key flag for every provider, never the key itself", () => {
    const status = { provider: "openai", model: "gpt-5.6-luna", hasApiKey: { openai: true, anthropic: false }, database: "backquery_db" };
    expect(SettingsStatusSchema.safeParse(status).success).toBe(true);
    expect(SettingsStatusSchema.safeParse({ ...status, hasApiKey: { openai: true } }).success).toBe(false);
  });
});
