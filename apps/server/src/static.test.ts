import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { createFakeBatchesRepo, createFakeGenerator, createFakeItemsRepo, createFakeSettingsRepo } from "../test/fakes";
import { createMemoryLogger } from "../test/memory-logger";
import { createApp } from "./app";

// A stand-in for apps/web/dist: what `vite build` produces.
const dir = mkdtempSync(join(tmpdir(), "backquery-static-"));
writeFileSync(join(dir, "index.html"), "<!doctype html><title>Backquery Studio</title>");
afterAll(() => rmSync(dir, { recursive: true, force: true }));

function makeApp(staticDir: string | undefined) {
  return createApp({
    items: createFakeItemsRepo(),
    settings: createFakeSettingsRepo(),
    batches: createFakeBatchesRepo(),
    generator: createFakeGenerator(),
    apiKeys: { openai: undefined, anthropic: undefined },
    logger: createMemoryLogger().logger,
    allowedHosts: [],
    databaseName: "backquery_db",
    staticDir,
  });
}

describe("serving the built web app (production mode)", () => {
  it("serves index.html at / when a static folder is configured", async () => {
    const res = await request(makeApp(dir)).get("/");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/text\/html/);
    expect(res.text).toContain("Backquery Studio");
  });

  it("still answers the API, and unknown API paths with JSON, not the page", async () => {
    const app = makeApp(dir);
    expect((await request(app).get("/api/items")).status).toBe(200);
    const res = await request(app).get("/api/nope");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Not found" });
  });

  it("applies the Host check to the page too", async () => {
    const res = await request(makeApp(dir)).get("/").set("Host", "attacker.example");
    expect(res.status).toBe(403);
  });

  it("serves no page in development, when no static folder is set", async () => {
    expect((await request(makeApp(undefined)).get("/")).status).toBe(404);
  });
});
