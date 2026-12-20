import { describe, expect, it } from "vitest";
import { createMemoryLogger } from "../../test/memory-logger";
import { createLoggedFetch } from "./logged-fetch";

describe("createLoggedFetch", () => {
  it("logs every HTTP attempt with host, method, path, status, duration, and the provider's request id", async () => {
    const { logger, entries } = createMemoryLogger();
    const baseFetch: typeof fetch = async () =>
      new Response("{}", { status: 429, headers: { "x-request-id": "req_123" } });
    const loggedFetch = createLoggedFetch(logger, baseFetch);

    await loggedFetch("https://api.openai.com/v1/chat/completions", { method: "POST" });

    expect(entries()).toHaveLength(1);
    expect(entries()[0]).toMatchObject({
      event: "llm.http",
      host: "api.openai.com",
      method: "POST",
      path: "/v1/chat/completions",
      status: 429,
      requestId: "req_123",
    });
    expect(typeof entries()[0]?.durationMs).toBe("number");
  });

  it("reads Anthropic's request id header too", async () => {
    const { logger, entries } = createMemoryLogger();
    const loggedFetch = createLoggedFetch(logger, async () => new Response("{}", { status: 200, headers: { "request-id": "req_ant_1" } }));
    await loggedFetch("https://api.anthropic.com/v1/messages", { method: "POST" });
    expect(entries()[0]).toMatchObject({ host: "api.anthropic.com", requestId: "req_ant_1" });
  });

  it("never logs the x-api-key header (Anthropic's key header)", async () => {
    const { logger, raw } = createMemoryLogger();
    const loggedFetch = createLoggedFetch(logger, async () => new Response("{}", { status: 200 }));
    await loggedFetch("https://api.anthropic.com/v1/messages", { headers: { "x-api-key": "sk-ant-SECRET" } });
    expect(raw()).not.toContain("sk-ant-SECRET");
  });

  it("never logs the Authorization header", async () => {
    const { logger, raw } = createMemoryLogger();
    const loggedFetch = createLoggedFetch(logger, async () => new Response("{}", { status: 200 }));
    await loggedFetch("https://api.openai.com/v1/models", { headers: { Authorization: "Bearer sk-SECRET" } });
    expect(raw()).not.toContain("sk-SECRET");
  });

  it("logs a network failure and re-throws it", async () => {
    const { logger, entries } = createMemoryLogger();
    const loggedFetch = createLoggedFetch(logger, async () => {
      throw new TypeError("fetch failed");
    });
    await expect(loggedFetch("https://api.openai.com/v1/models")).rejects.toThrow("fetch failed");
    expect(entries()[0]).toMatchObject({ event: "llm.http", level: "warn", error: "TypeError" });
  });
});
