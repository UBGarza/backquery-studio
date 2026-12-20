import type { GenerateResponse, GenerationDetails, GenerationRecord } from "@backquery/shared";

/**
 * One line for the eye: "gpt-5.6-luna · 1.2 s · 212 in / 15 out tokens · 64 reasoning · 128 cached".
 * Parts the provider didn't report are left out; zero cached tokens are too, since that's the usual case.
 */
export function formatDetails(d: GenerationDetails): string {
  const parts = [d.model, `${(d.durationMs / 1000).toFixed(1)} s`];
  if (d.inputTokens !== null && d.outputTokens !== null) {
    parts.push(`${d.inputTokens.toLocaleString()} in / ${d.outputTokens.toLocaleString()} out tokens`);
  }
  if (d.reasoningTokens !== null) parts.push(`${d.reasoningTokens.toLocaleString()} reasoning`);
  if (d.cachedTokens !== null && d.cachedTokens > 0) parts.push(`${d.cachedTokens.toLocaleString()} cached`);
  return parts.join(" · ");
}

/** A warning when the model didn't finish normally, or null when it did. */
export function finishWarning(finishReason: string | null): string | null {
  switch (finishReason) {
    case null:
    case "stop":
      return null;
    case "length":
      return "The model's answer was cut off (it hit its length limit). Check the question before saving.";
    case "content_filter":
      return "A content filter blocked part of the answer. Check the question before saving.";
    default:
      return `The model stopped unexpectedly (${finishReason}). Check the question before saving.`;
  }
}

/** What to save with a record about where its question came from. */
export function toGenerationRecord({ query, details }: GenerateResponse): GenerationRecord {
  return {
    generatedQuery: query,
    provider: details.provider,
    model: details.model,
    durationMs: details.durationMs,
    inputTokens: details.inputTokens,
    outputTokens: details.outputTokens,
    reasoningTokens: details.reasoningTokens,
  };
}
