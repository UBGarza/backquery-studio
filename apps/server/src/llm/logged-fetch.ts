import type { Logger } from "../logging/logger";

/**
 * Wrap fetch so every HTTP request a model SDK makes is logged, including its automatic retries.
 * Logged: host, method, path, status, duration, and the provider's request id (to match its dashboard).
 * Never logged: headers (they carry the API key) or request/response bodies.
 */
export function createLoggedFetch(logger: Logger, baseFetch: typeof fetch = fetch): typeof fetch {
  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const method = init?.method ?? (input instanceof Request ? input.method : "GET");
    const started = performance.now();
    const elapsed = () => Math.round(performance.now() - started);

    try {
      const response = await baseFetch(input, init);
      const entry = {
        event: "llm.http",
        host: url.host,
        method,
        path: url.pathname,
        status: response.status,
        durationMs: elapsed(),
        // OpenAI calls it x-request-id; Anthropic, request-id.
        requestId: response.headers.get("x-request-id") ?? response.headers.get("request-id") ?? undefined,
      };
      if (response.ok) logger.info(entry, "Model API HTTP request");
      else logger.warn(entry, "Model API HTTP request returned an error status");
      return response;
    } catch (err: unknown) {
      logger.warn(
        { event: "llm.http", host: url.host, method, path: url.pathname, durationMs: elapsed(), error: err instanceof Error ? err.name : "unknown" },
        "Model API HTTP request failed",
      );
      throw err;
    }
  };
}
