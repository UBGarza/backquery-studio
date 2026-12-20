import Anthropic from "@anthropic-ai/sdk";
import { hasStatus, MAX_RETRIES, type CompleteResult, type ProviderAdapter } from "./adapter";
import { LlmError } from "./errors";
import { createLoggedFetch } from "./logged-fetch";
import type { ChatMessage } from "./prompt";

/**
 * Required by the Messages API. Current Claude models think before answering, and thinking counts
 * toward this limit, so it's generous: it's a ceiling, and only the tokens actually used are billed.
 */
export const ANTHROPIC_MAX_TOKENS = 16_000;

/**
 * Models that accept Anthropic's server-side refusal fallback. If one of them declines a request,
 * the API runs it again on a fallback model in the same call. Other models reject the parameter.
 */
const FALLBACK_MODELS: ReadonlySet<string> = new Set([
  "claude-opus-5-5",
  "claude-opus-5",
  "claude-sonnet-5-5",
  "claude-fable-5-2",
  "claude-fable-5-1",
]);

/**
 * Our two chat messages, as a Messages API request: the system prompt goes in its own field.
 * No temperature or thinking settings: current models choose their own thinking, and reject sampling settings.
 */
export function buildAnthropicRequest(model: string, messages: ChatMessage[]): Anthropic.Beta.MessageCreateParamsNonStreaming {
  const system = messages
    .filter((m) => m.role === "system")
    .map((m) => m.content)
    .join("\n\n");
  const conversation = messages.flatMap((m) => (m.role === "user" ? [{ role: "user" as const, content: m.content }] : []));
  return {
    model,
    max_tokens: ANTHROPIC_MAX_TOKENS,
    system,
    messages: conversation,
    ...(FALLBACK_MODELS.has(model) ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
  };
}

/**
 * The parts of a Messages API reply we read. The SDK's BetaMessage fits this shape (the compiler checks
 * that where the real reply is passed in); a narrower shape keeps the tests' sample replies small.
 */
type AnthropicReply = {
  model: string;
  stop_reason: string | null;
  content: ReadonlyArray<{ type: string; text?: string }>;
  usage: {
    input_tokens: number;
    output_tokens: number;
    cache_read_input_tokens: number | null;
    cache_creation_input_tokens: number | null;
  };
};

/** Translate stop reasons that mean the same thing as OpenAI's, so one warning works for both. */
function finishReasonOf(stopReason: string | null): string | null {
  switch (stopReason) {
    case "end_turn":
      return "stop";
    case "max_tokens":
      return "length";
    default:
      return stopReason;
  }
}

/** A Messages API reply → the shared result. A refusal becomes an error with a readable message. */
export function toCompleteResult(reply: AnthropicReply): CompleteResult {
  if (reply.stop_reason === "refusal") {
    throw new LlmError("Claude declined to write a question for this passage. Try rewording it, or choose another model in Settings.");
  }
  // Keep only text blocks: thinking blocks (empty by default) and fallback markers aren't part of the answer.
  const text = reply.content.flatMap((block) => (block.type === "text" && typeof block.text === "string" ? [block.text] : []));
  const { usage } = reply;
  const cached = usage.cache_read_input_tokens;
  return {
    content: text.length > 0 ? text.join("") : null,
    model: reply.model,
    finishReason: finishReasonOf(reply.stop_reason),
    usage: {
      // Anthropic counts cached input separately; OpenAI includes it. Add it back, so "in" means the same.
      inputTokens: usage.input_tokens + (cached ?? 0) + (usage.cache_creation_input_tokens ?? 0),
      outputTokens: usage.output_tokens,
      // Thinking tokens are included in output_tokens, not reported separately.
      reasoningTokens: null,
      cachedTokens: cached,
    },
  };
}

/** Anthropic, through the official SDK's Messages API. */
export const anthropicAdapter: ProviderAdapter = {
  connect(apiKey, logger) {
    const client = new Anthropic({ apiKey, maxRetries: MAX_RETRIES, fetch: createLoggedFetch(logger) });
    return async ({ model, messages }) => {
      const response = await client.beta.messages.create(buildAnthropicRequest(model, messages));
      return toCompleteResult(response);
    };
  },

  describeFailure(err, model) {
    if (!hasStatus(err)) return "Could not reach Anthropic. Check your internet connection and try again.";
    switch (err.status) {
      case 401:
        return "Anthropic rejected the API key. Check ANTHROPIC_API_KEY in .env.";
      case 402:
        return "Your Anthropic account has a billing problem (for example, no credits left). Check billing in the Claude Console, then try again.";
      case 403:
        return "This Anthropic API key isn't allowed to use that model.";
      case 404:
        return `Anthropic doesn't recognize the model "${model}". Choose another in Settings.`;
      case 429:
        return "Anthropic rate limit reached. Wait a moment and try again.";
      case 529:
        return "Anthropic is temporarily overloaded. Try again in a moment.";
      default:
        return `Anthropic request failed (HTTP ${err.status}). Check the model name in Settings, then try again.`;
    }
  },
};
