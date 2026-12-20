import OpenAI from "openai";
import { errorType, hasStatus, MAX_RETRIES, type ProviderAdapter } from "./adapter";
import { createLoggedFetch } from "./logged-fetch";

/** OpenAI, through the official SDK's Chat Completions API. */
export const openAiAdapter: ProviderAdapter = {
  connect(apiKey, logger) {
    const client = new OpenAI({ apiKey, maxRetries: MAX_RETRIES, fetch: createLoggedFetch(logger) });
    return async ({ model, messages }) => {
      const response = await client.chat.completions.create({ model, messages });
      const choice = response.choices[0];
      const usage = response.usage;
      return {
        content: choice?.message.content ?? null,
        model: response.model,
        // OpenAI's values ("stop", "length", "content_filter") are the shared ones already.
        finishReason: choice?.finish_reason ?? null,
        usage: usage
          ? {
              inputTokens: usage.prompt_tokens,
              outputTokens: usage.completion_tokens,
              reasoningTokens: usage.completion_tokens_details?.reasoning_tokens ?? null,
              cachedTokens: usage.prompt_tokens_details?.cached_tokens ?? null,
            }
          : null,
      };
    };
  },

  describeFailure(err, model) {
    if (!hasStatus(err)) return "Could not reach OpenAI. Check your internet connection and try again.";
    switch (err.status) {
      case 401:
        return "OpenAI rejected the API key. Check OPENAI_API_KEY in .env.";
      case 403:
        return "This API key isn't allowed to use that model or feature.";
      case 404:
        return `OpenAI doesn't recognize the model "${model}". Choose another in Settings.`;
      case 429:
        // The same status means two different things: "slow down" or "no credits left".
        if (errorType(err) === "insufficient_quota") {
          return "Your OpenAI account is out of credits. Add credits in your OpenAI billing settings, then try again.";
        }
        return "OpenAI rate limit or quota exceeded. Wait a moment or check your OpenAI billing.";
      default:
        return `OpenAI request failed (HTTP ${err.status}). Try again.`;
    }
  },
};
