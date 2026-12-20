import { describe, expect, expectTypeOf, it } from "vitest";
import {
  GenerateResponseSchema,
  LIMITS,
  QaInputSchema,
  QaItemSchema,
  SaveItemRequestSchema,
  UpdateSettingsRequestSchema,
  type GenerationRecord,
  type QaItem,
} from "./schemas";

const validInput = {
  artist: "Björk",
  topic: "Homogenic",
  passage: "Homogenic was released in 1997 and co-produced by Mark Bell.",
};

describe("QaInputSchema", () => {
  it("trims surrounding whitespace and keeps non-ASCII text", () => {
    const parsed = QaInputSchema.parse({ ...validInput, artist: " Björk " });
    expect(parsed.artist).toBe("Björk");
  });

  it("rejects a whitespace-only field", () => {
    const result = QaInputSchema.safeParse({ artist: "   ", topic: "t", passage: "p" });
    expect(result.success).toBe(false);
  });

  it("accepts a passage at the limit and rejects one over it", () => {
    const atLimit = "a".repeat(LIMITS.passage);
    const overLimit = "a".repeat(LIMITS.passage + 1);
    expect(QaInputSchema.safeParse({ ...validInput, passage: atLimit }).success).toBe(true);
    expect(QaInputSchema.safeParse({ ...validInput, passage: overLimit }).success).toBe(false);
  });

  it("uses a 10,000-character passage limit", () => {
    expect(LIMITS.passage).toBe(10000);
  });
});

describe("SaveItemRequestSchema", () => {
  it("rejects a missing query", () => {
    expect(SaveItemRequestSchema.safeParse(validInput).success).toBe(false);
  });

  it("rejects an empty query", () => {
    expect(SaveItemRequestSchema.safeParse({ ...validInput, query: "  " }).success).toBe(false);
  });

  it("accepts a complete record", () => {
    const result = SaveItemRequestSchema.safeParse({ ...validInput, query: "Who co-produced Homogenic?" });
    expect(result.success).toBe(true);
  });
});

describe("UpdateSettingsRequestSchema", () => {
  it("rejects an empty update", () => {
    expect(UpdateSettingsRequestSchema.safeParse({}).success).toBe(false);
  });

  it("accepts a model-only update", () => {
    expect(UpdateSettingsRequestSchema.safeParse({ model: "x" }).success).toBe(true);
  });

  it("accepts a provider on its own (the server brings back that provider's model)", () => {
    expect(UpdateSettingsRequestSchema.safeParse({ provider: "anthropic" }).success).toBe(true);
  });

  it("accepts a provider with the model", () => {
    expect(UpdateSettingsRequestSchema.safeParse({ provider: "anthropic", model: "claude-opus-5-5" }).success).toBe(true);
  });

  it("rejects a provider the app doesn't support", () => {
    expect(UpdateSettingsRequestSchema.safeParse({ provider: "acme", model: "x" }).success).toBe(false);
  });

  it("rejects an apiKey, because the key can only come from the server's environment", () => {
    expect(UpdateSettingsRequestSchema.safeParse({ model: "x", apiKey: "sk" }).success).toBe(false);
  });
});

describe("QaItemSchema", () => {
  const item = { ...validInput, query: "q?", id: 1, createdAt: "2026-12-07T10:00:00.000Z" };

  it("accepts an ISO timestamp", () => {
    expect(QaItemSchema.safeParse(item).success).toBe(true);
  });

  it("reads a missing batch name as null", () => {
    expect(QaItemSchema.parse(item).batchName).toBeNull();
    expect(QaItemSchema.parse({ ...item, batchName: "Lote 1" }).batchName).toBe("Lote 1");
  });

  it("rejects a non-ISO createdAt", () => {
    expect(QaItemSchema.safeParse({ ...item, createdAt: "yesterday" }).success).toBe(false);
  });

  it("infers the expected TypeScript type", () => {
    expectTypeOf<QaItem>().toEqualTypeOf<{
      artist: string;
      topic: string;
      passage: string;
      query: string;
      id: number;
      createdAt: string;
      generation: GenerationRecord | null;
      batchName: string | null;
      passageId: string | null;
      sourceUrl: string | null;
    }>();
  });
});

const generation = {
  generatedQuery: "When was Homogenic released, and who co-produced it?",
  provider: "openai",
  model: "gpt-5.6-luna",
  durationMs: 950,
  inputTokens: 212,
  outputTokens: 15,
  reasoningTokens: 0,
};

describe("generation details", () => {
  it("a generate response carries the question and the details", () => {
    const details = { ...generation, cachedTokens: null, finishReason: "stop" };
    const { generatedQuery: _, ...rest } = details;
    expect(GenerateResponseSchema.safeParse({ query: "q?", details: rest }).success).toBe(true);
  });

  it("token counts may be null (OpenAI doesn't always report usage)", () => {
    const details = { provider: "anthropic", model: "m", durationMs: 1, inputTokens: null, outputTokens: null, reasoningTokens: null, cachedTokens: null, finishReason: null };
    expect(GenerateResponseSchema.safeParse({ query: "q?", details }).success).toBe(true);
  });

  it("a save may include where the question came from", () => {
    const result = SaveItemRequestSchema.safeParse({ ...validInput, query: "Who co-produced Homogenic?", generation });
    expect(result.success && result.data.generation).toEqual(generation);
  });

  it("a saved record may not know its provider (records saved before providers existed)", () => {
    const result = SaveItemRequestSchema.safeParse({ ...validInput, query: "q?", generation: { ...generation, provider: null } });
    expect(result.success).toBe(true);
  });

  it("generation details name the provider that answered", () => {
    const { generatedQuery: _, ...rest } = { ...generation, cachedTokens: null, finishReason: "stop" };
    const { provider: __, ...withoutProvider } = rest;
    expect(GenerateResponseSchema.safeParse({ query: "q?", details: withoutProvider }).success).toBe(false);
  });

  it("a save without generation details stores null, so older clients and records still work", () => {
    const result = SaveItemRequestSchema.safeParse({ ...validInput, query: "q?" });
    expect(result.success && result.data.generation).toBeNull();
  });

  it("rejects negative or fractional token counts", () => {
    for (const inputTokens of [-1, 1.5]) {
      const bad = { ...validInput, query: "q?", generation: { ...generation, inputTokens } };
      expect(SaveItemRequestSchema.safeParse(bad).success).toBe(false);
    }
  });
});
