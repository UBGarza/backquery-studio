import type { GenerationDetails, Provider, QaInput } from "@backquery/shared";
import type { Logger } from "../logging/logger";
import { errorType, hasStatus, type CompleteResult, type ProviderAdapter } from "./adapter";
import { anthropicAdapter } from "./anthropic";
import { LlmError } from "./errors";
import { openAiAdapter } from "./openai";
import { buildMessages, cleanQuery } from "./prompt";

/** What the rest of the server needs from a language model. Routes depend on this, not on any SDK. */
export interface QueryGenerator {
  generate(input: QaInput, opts: { provider: Provider; apiKey: string; model: string }): Promise<GenerationResult>;
}

/** A generated question plus what we learned about producing it. */
export type GenerationResult = { query: string; details: GenerationDetails };

/** One adapter per provider. A Record keyed by Provider: adding a provider without an adapter won't compile. */
export const DEFAULT_ADAPTERS: Record<Provider, ProviderAdapter> = {
  openai: openAiAdapter,
  anthropic: anthropicAdapter,
};

/**
 * The provider-neutral part: build the prompt, time the call, clean the answer, log one summary.
 * Which API is called, and how its errors are explained, is up to the chosen provider's adapter.
 */
export function createGenerator(opts: {
  logger: Logger;
  adapters?: Record<Provider, ProviderAdapter>;
}): QueryGenerator {
  const { logger, adapters = DEFAULT_ADAPTERS } = opts;

  return {
    async generate(input, { provider, apiKey, model }) {
      const adapter = adapters[provider];
      const started = performance.now();
      const base = { event: "llm.generate", provider, model, passageChars: input.passage.length };
      const elapsed = () => Math.round(performance.now() - started);

      let result: CompleteResult;
      try {
        result = await adapter.connect(apiKey, logger)({ model, messages: buildMessages(input) });
      } catch (err: unknown) {
        // An LlmError was written by our own code (e.g. a refusal) and is already safe to show.
        const message = err instanceof LlmError ? err.message : adapter.describeFailure(err, model);
        logger.warn(
          {
            ...base,
            outcome: "error",
            durationMs: elapsed(),
            status: hasStatus(err) ? err.status : undefined,
            errorType: errorType(err),
            reason: message,
          },
          "Query generation failed",
        );
        throw new LlmError(message);
      }

      const query = cleanQuery(result.content ?? "");
      const details: GenerationDetails = {
        provider,
        model: result.model,
        durationMs: elapsed(),
        inputTokens: result.usage?.inputTokens ?? null,
        outputTokens: result.usage?.outputTokens ?? null,
        reasoningTokens: result.usage?.reasoningTokens ?? null,
        cachedTokens: result.usage?.cachedTokens ?? null,
        finishReason: result.finishReason,
      };
      logger.info({ ...base, ...details, model, answeredBy: result.model, outcome: "ok" }, "Query generated");
      logger.debug({ event: "llm.generate.query", query }, "Generated query text");
      return { query, details };
    },
  };
}
