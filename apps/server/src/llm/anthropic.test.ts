import { describe, expect, it } from "vitest";
import { anthropicAdapter, ANTHROPIC_MAX_TOKENS, buildAnthropicRequest, toCompleteResult } from "./anthropic";
import { LlmError } from "./errors";
import type { ChatMessage } from "./prompt";

const messages: ChatMessage[] = [
  { role: "system", content: "SYSTEM PROMPT" },
  { role: "user", content: "Artist: Björk" },
];

describe("buildAnthropicRequest", () => {
  it("sends the system prompt in its own field and the user message as the only message", () => {
    const req = buildAnthropicRequest("claude-haiku-5-5", messages);
    expect(req).toMatchObject({
      model: "claude-haiku-5-5",
      max_tokens: ANTHROPIC_MAX_TOKENS,
      system: "SYSTEM PROMPT",
      messages: [{ role: "user", content: "Artist: Björk" }],
    });
  });

  it("turns on Anthropic's refusal fallback for models that support it", () => {
    const req = buildAnthropicRequest("claude-opus-5-5", messages);
    expect(req).toMatchObject({ betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" });
  });

  it("leaves the fallback off for other models, which would reject it", () => {
    const req = buildAnthropicRequest("claude-haiku-5-5", messages);
    expect(req).not.toHaveProperty("fallbacks");
    expect(req).not.toHaveProperty("betas");
  });

  it("sends no sampling settings such as temperature (current models reject them)", () => {
    expect(buildAnthropicRequest("claude-opus-5-5", messages)).not.toHaveProperty("temperature");
  });
});

/** A reply shaped like the Messages API's. */
function reply(overrides: Partial<Parameters<typeof toCompleteResult>[0]> = {}) {
  return {
    model: "claude-opus-5-5",
    stop_reason: "end_turn",
    content: [
      { type: "thinking", thinking: "" },
      { type: "text", text: "Who produced " },
      { type: "text", text: "Homogenic?" },
    ],
    usage: { input_tokens: 200, output_tokens: 40, cache_read_input_tokens: null, cache_creation_input_tokens: null },
    ...overrides,
  };
}

describe("toCompleteResult", () => {
  it("keeps only the text, skipping thinking blocks", () => {
    expect(toCompleteResult(reply()).content).toBe("Who produced Homogenic?");
  });

  it("returns no content when there is no text", () => {
    expect(toCompleteResult(reply({ content: [] })).content).toBeNull();
  });

  it("translates stop reasons to the shared values", () => {
    expect(toCompleteResult(reply({ stop_reason: "end_turn" })).finishReason).toBe("stop");
    expect(toCompleteResult(reply({ stop_reason: "max_tokens" })).finishReason).toBe("length");
    expect(toCompleteResult(reply({ stop_reason: "stop_sequence" })).finishReason).toBe("stop_sequence");
    expect(toCompleteResult(reply({ stop_reason: null })).finishReason).toBeNull();
  });

  it("counts cached input as input, as OpenAI does, and reports it as cached", () => {
    const usage = { input_tokens: 10, output_tokens: 40, cache_read_input_tokens: 190, cache_creation_input_tokens: 5 };
    expect(toCompleteResult(reply({ usage })).usage).toEqual({
      inputTokens: 205,
      outputTokens: 40,
      reasoningTokens: null,
      cachedTokens: 190,
    });
  });

  it("reports the model that actually answered, which may be a fallback model", () => {
    expect(toCompleteResult(reply({ model: "claude-opus-5" })).model).toBe("claude-opus-5");
  });

  it("explains a refusal instead of returning an empty question", () => {
    expect(() => toCompleteResult(reply({ stop_reason: "refusal", content: [] }))).toThrow(LlmError);
    expect(() => toCompleteResult(reply({ stop_reason: "refusal", content: [] }))).toThrow(/declined/);
  });
});

describe("anthropicAdapter.describeFailure", () => {
  const apiError = (status: number) => Object.assign(new Error("key sk-ant-SECRET is invalid"), { status });

  it.each([
    [401, /rejected the API key\. Check ANTHROPIC_API_KEY/],
    [402, /billing/],
    [403, /isn't allowed to use that model/],
    [404, /doesn't recognize the model "claude-x"/],
    [429, /rate limit/],
    [529, /overloaded/],
    [500, /HTTP 500/],
  ])("HTTP %i gets a readable message that never echoes the error text", (status, expected) => {
    const message = anthropicAdapter.describeFailure(apiError(status), "claude-x");
    expect(message).toMatch(expected);
    expect(message).not.toContain("SECRET");
  });

  it("reports a network failure as unreachable", () => {
    expect(anthropicAdapter.describeFailure(new TypeError("fetch failed"), "claude-x")).toMatch(/Could not reach Anthropic/);
  });
});
