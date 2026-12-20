import { describe, expect, it } from "vitest";
import { makeQaInput } from "../../test/factories";
import { createMemoryLogger } from "../../test/memory-logger";
import { LlmError } from "./errors";
import type { CompleteFn, CompleteResult } from "./adapter";
import { anthropicAdapter } from "./anthropic";
import { createGenerator, DEFAULT_ADAPTERS } from "./generator";
import { openAiAdapter } from "./openai";

const input = makeQaInput({ passage: "Released in 1997." });
const opts = { provider: "openai", apiKey: "sk-live-SECRET123", model: "gpt-5.6-luna" } as const;

/** Builds a generator around a fake OpenAI call (OpenAI's real error messages), so no test reaches the network. */
function generatorWith(impl: CompleteFn, logLevel?: "info") {
  const memory = createMemoryLogger(logLevel);
  const adapters = { ...DEFAULT_ADAPTERS, openai: { ...openAiAdapter, connect: () => impl } };
  const generator = createGenerator({ logger: memory.logger, adapters });
  return { generator, ...memory };
}

const reply = (content: string | null, overrides: Partial<CompleteResult> = {}): CompleteResult => ({
  content,
  model: "gpt-5.6-luna-2026-11-20",
  finishReason: "stop",
  usage: { inputTokens: 120, outputTokens: 12, reasoningTokens: 0, cachedTokens: 0 },
  ...overrides,
});

/** An error shaped like the ones the OpenAI SDK throws: it carries an HTTP status. */
function apiError(status: number, message: string, extra: Record<string, unknown> = {}): Error {
  return Object.assign(new Error(message), { status }, extra);
}

describe("createGenerator", () => {
  it("calls the chosen provider and records it in the details", async () => {
    const memory = createMemoryLogger();
    const adapters = {
      openai: { ...openAiAdapter, connect: (): CompleteFn => async () => { throw new Error("wrong provider"); } },
      anthropic: { ...anthropicAdapter, connect: (): CompleteFn => async () => reply("Q?", { model: "claude-opus-5-5" }) },
    };
    const generator = createGenerator({ logger: memory.logger, adapters });
    const result = await generator.generate(input, { provider: "anthropic", apiKey: "sk-ant", model: "claude-opus-5-5" });
    expect(result.details).toMatchObject({ provider: "anthropic", model: "claude-opus-5-5" });
    expect(memory.entries().find((e) => e.event === "llm.generate")).toMatchObject({ provider: "anthropic", outcome: "ok" });
  });

  it("keeps a provider's own explanation, such as a refusal, as the message", async () => {
    const { generator } = generatorWith(async () => {
      throw new LlmError("Claude declined to write a question for this passage.");
    });
    await expect(generator.generate(input, opts)).rejects.toThrow("Claude declined to write a question for this passage.");
  });

  it("returns the cleaned model output", async () => {
    const { generator } = generatorWith(async () => reply('"When was Homogenic released?"'));
    expect((await generator.generate(input, opts)).query).toBe("When was Homogenic released?");
  });

  it("returns the details OpenAI reported, plus how long the call took", async () => {
    const { generator } = generatorWith(async () => reply("Q?"));
    const { details } = await generator.generate(input, opts);
    expect(details).toMatchObject({
      model: "gpt-5.6-luna-2026-11-20",
      inputTokens: 120,
      outputTokens: 12,
      reasoningTokens: 0,
      cachedTokens: 0,
      finishReason: "stop",
    });
    expect(Number.isInteger(details.durationMs)).toBe(true);
  });

  it("reports null token counts when OpenAI sends no usage", async () => {
    const { generator } = generatorWith(async () => reply("Q?", { usage: null }));
    const { details } = await generator.generate(input, opts);
    expect(details).toMatchObject({ inputTokens: null, outputTokens: null, reasoningTokens: null, cachedTokens: null });
  });

  it("passes the model and the built messages to OpenAI", async () => {
    let seen: Parameters<CompleteFn>[0] | undefined;
    const { generator } = generatorWith(async (params) => {
      seen = params;
      return reply("Q?");
    });
    await generator.generate(input, opts);
    expect(seen?.model).toBe("gpt-5.6-luna");
    expect(seen?.messages[1]?.content).toContain("Released in 1997.");
  });

  it("explains a rejected key without echoing any of it", async () => {
    const { generator } = generatorWith(async () => {
      throw apiError(401, "Incorrect API key provided: sk-live-SECRET123");
    });
    const err: unknown = await generator.generate(input, opts).catch((e: unknown) => e);
    if (!(err instanceof LlmError)) throw new Error("expected an LlmError");
    expect(err.message).toMatch(/rejected the API key/);
    expect(err.message).not.toContain("SECRET");
  });

  it("names an unknown model", async () => {
    const { generator } = generatorWith(async () => {
      throw apiError(404, "The model does not exist");
    });
    await expect(generator.generate(input, opts)).rejects.toThrow(/gpt-5.6-luna/);
  });

  it("reports rate limits", async () => {
    const { generator } = generatorWith(async () => {
      throw apiError(429, "Rate limit reached");
    });
    await expect(generator.generate(input, opts)).rejects.toThrow(/rate limit or quota/);
  });

  it("tells the user when the account is out of credits, not to just wait", async () => {
    const { generator } = generatorWith(async () => {
      throw apiError(429, "You exceeded your current quota", { type: "insufficient_quota" });
    });
    await expect(generator.generate(input, opts)).rejects.toThrow(/out of credits/);
  });

  it("explains a key that isn't allowed to use the model", async () => {
    const { generator } = generatorWith(async () => {
      throw apiError(403, "Project does not have access: sk-live-SECRET123");
    });
    const err: unknown = await generator.generate(input, opts).catch((e: unknown) => e);
    if (!(err instanceof LlmError)) throw new Error("expected an LlmError");
    expect(err.message).toMatch(/isn't allowed to use that model/);
    expect(err.message).not.toContain("SECRET");
  });

  it("reports any other HTTP failure with its status, not OpenAI's message", async () => {
    const { generator } = generatorWith(async () => {
      throw apiError(500, "Internal details sk-live-SECRET123");
    });
    const err: unknown = await generator.generate(input, opts).catch((e: unknown) => e);
    if (!(err instanceof LlmError)) throw new Error("expected an LlmError");
    expect(err.message).toBe("OpenAI request failed (HTTP 500). Try again.");
  });

  it("reports a network failure as unreachable", async () => {
    const { generator } = generatorWith(async () => {
      throw new TypeError("fetch failed");
    });
    await expect(generator.generate(input, opts)).rejects.toThrow(/Could not reach OpenAI/);
  });

  it("treats an empty response as an error", async () => {
    const { generator } = generatorWith(async () => reply(null));
    await expect(generator.generate(input, opts)).rejects.toThrow(LlmError);
  });
});

describe("generation logging", () => {
  it("logs one summary per successful generation: model, tokens, sizes, duration", async () => {
    const { generator, entries } = generatorWith(async () => reply("When was it released?"));
    await generator.generate(input, opts);
    const summary = entries().find((e) => e.event === "llm.generate");
    expect(summary).toMatchObject({
      level: "info",
      outcome: "ok",
      provider: "openai",
      model: "gpt-5.6-luna",
      inputTokens: 120,
      outputTokens: 12,
      reasoningTokens: 0,
      passageChars: input.passage.length,
    });
    expect(typeof summary?.durationMs).toBe("number");
  });

  it("logs a failed generation as a warning with the status and error type, never the key", async () => {
    const { generator, entries, raw } = generatorWith(async () => {
      throw apiError(429, "quota: sk-live-SECRET123", { type: "insufficient_quota" });
    });
    await generator.generate(input, opts).catch(() => undefined);
    expect(entries().find((e) => e.event === "llm.generate")).toMatchObject({
      level: "warn",
      outcome: "error",
      model: "gpt-5.6-luna",
      status: 429,
      errorType: "insufficient_quota",
    });
    expect(raw()).not.toContain("SECRET");
  });

  it("does not log the passage text at info level", async () => {
    const { generator, raw } = generatorWith(async () => reply("Q?"), "info");
    await generator.generate(input, opts);
    expect(raw()).not.toContain("Released in 1997.");
  });
});
