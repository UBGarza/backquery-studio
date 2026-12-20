import type { BatchRowInput, GenerationDetails, GenerationRecord, QaInput, QaItem } from "@backquery/shared";
import type { GenerationResult } from "../src/llm/generator";

/**
 * Valid input with sensible defaults. A test overrides only the field it's about:
 *   makeQaInput({ passage: "a".repeat(10001) })
 */
export function makeQaInput(overrides: Partial<QaInput> = {}): QaInput {
  return {
    artist: "Björk",
    topic: "Homogenic",
    passage: "Homogenic is the third studio album by Björk, released in September 1997.",
    ...overrides,
  };
}

/** One uploaded batch row: the three fields, and no passage_id or source_url unless a test adds them. */
export function makeBatchRow(overrides: Partial<BatchRowInput> = {}): BatchRowInput {
  return { ...makeQaInput(), passageId: null, sourceUrl: null, ...overrides };
}

/** A valid saved item (as the API returns it), with sensible defaults. */
export function makeQaItem(overrides: Partial<QaItem> = {}): QaItem {
  return {
    ...makeQaInput(),
    query: "When was Homogenic released?",
    id: 1,
    createdAt: "2026-12-07T10:00:00.000Z",
    generation: null,
    batchName: null,
    passageId: null, sourceUrl: null,
    ...overrides,
  };
}

/** What one successful OpenAI call reports, with sensible defaults. */
export function makeGenerationDetails(overrides: Partial<GenerationDetails> = {}): GenerationDetails {
  return {
    provider: "openai",
    model: "gpt-5.6-luna",
    durationMs: 950,
    inputTokens: 212,
    outputTokens: 15,
    reasoningTokens: 0,
    cachedTokens: 0,
    finishReason: "stop",
    ...overrides,
  };
}

/** A generator's result: the question plus its details. */
export function makeGenerationResult(query = "What is the fake question?"): GenerationResult {
  return { query, details: makeGenerationDetails() };
}

/** What's saved with a record about where its question came from. */
export function makeGenerationRecord(overrides: Partial<GenerationRecord> = {}): GenerationRecord {
  return {
    generatedQuery: "When was Homogenic released, and who produced it?",
    provider: "openai",
    model: "gpt-5.6-luna",
    durationMs: 950,
    inputTokens: 212,
    outputTokens: 15,
    reasoningTokens: 0,
    ...overrides,
  };
}
