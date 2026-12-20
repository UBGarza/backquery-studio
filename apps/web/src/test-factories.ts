import type { GenerateResponse, GenerationDetails } from "@backquery/shared";

/** What one model call reported, with sensible defaults. Override only what a test is about. */
export function makeDetails(overrides: Partial<GenerationDetails> = {}): GenerationDetails {
  return {
    provider: "openai",
    model: "gpt-5.6-luna",
    durationMs: 1234,
    inputTokens: 212,
    outputTokens: 15,
    reasoningTokens: 0,
    cachedTokens: 0,
    finishReason: "stop",
    ...overrides,
  };
}

/** A /api/generate response for the given question. */
export function makeGenerated(query: string, details: Partial<GenerationDetails> = {}): GenerateResponse {
  return { query, details: makeDetails(details) };
}
