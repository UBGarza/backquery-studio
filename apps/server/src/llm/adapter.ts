import type { Logger } from "../logging/logger";
import type { ChatMessage } from "./prompt";

/** The result of one model call, in the same shape whichever provider answered. */
export type CompleteResult = {
  content: string | null;
  /** The exact model that answered (with a fallback, it can differ from the one requested). */
  model: string;
  /** "stop", "length", or "content_filter" where the provider's value means the same; otherwise its own value. */
  finishReason: string | null;
  usage: { inputTokens: number; outputTokens: number; reasoningTokens: number | null; cachedTokens: number | null } | null;
};

/** One model call: messages in, text out. The only shape the rest of the server needs from an SDK. */
export type CompleteFn = (params: { model: string; messages: ChatMessage[] }) => Promise<CompleteResult>;

/** Everything provider-specific lives behind this: how to call it, and how to explain its failures. */
export type ProviderAdapter = {
  /** Make a CompleteFn that uses this key. Every HTTP attempt is logged with `logger`. */
  connect(apiKey: string, logger: Logger): CompleteFn;
  /**
   * Turn an SDK failure into a message that's useful and safe to show.
   * Never pass the SDK's own message along: for a bad key it can include part of the key.
   */
  describeFailure(err: unknown, model: string): string;
};

/**
 * How many times an SDK may retry a failed request (rate limits, timeouts, 5xx).
 * The SDK defaults are 2; we use 1 so a hopeless failure (e.g. no credits) costs 2 requests, not 3.
 */
export const MAX_RETRIES = 1;

/** Does this error carry an HTTP status, as both SDKs' API errors do? */
export function hasStatus(err: unknown): err is { status: number } {
  return typeof err === "object" && err !== null && "status" in err && typeof err.status === "number";
}

/** The provider's machine-readable error type (e.g. "insufficient_quota", "overloaded_error"), if there is one. */
export function errorType(err: unknown): string | undefined {
  return typeof err === "object" && err !== null && "type" in err && typeof err.type === "string" ? err.type : undefined;
}
