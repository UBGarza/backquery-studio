import { QaItemSchema, SettingsStatusSchema } from "@backquery/shared";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { makeGenerationDetails, makeGenerationRecord, makeGenerationResult, makeQaInput, makeQaItem } from "../test/factories";
import { createFakeBatchesRepo, createFakeGenerator, createFakeItemsRepo, createFakeSettingsRepo } from "../test/fakes";
import { createMemoryLogger } from "../test/memory-logger";
import { LlmError } from "./llm/errors";
import { createApp, type AppDeps } from "./app";
import { toCsvRow } from "./routes/items";

const NO_KEYS = { openai: undefined, anthropic: undefined };

function makeApp(overrides: Partial<AppDeps> = {}) {
  return createApp({
    items: createFakeItemsRepo(),
    settings: createFakeSettingsRepo(),
    batches: createFakeBatchesRepo(),
    generator: createFakeGenerator(),
    apiKeys: NO_KEYS,
    logger: createMemoryLogger().logger,
    allowedHosts: [],
    databaseName: "backquery_db",
    ...overrides,
  });
}

const record = { ...makeQaInput(), query: "When was Homogenic released?" };

describe("GET /api/settings", () => {
  it("reports that a key is loaded without ever returning it", async () => {
    const res = await request(makeApp({ apiKeys: { ...NO_KEYS, openai: "sk-secret" } })).get("/api/settings");
    expect(res.status).toBe(200);
    expect(SettingsStatusSchema.parse(res.body)).toEqual({
      provider: "openai",
      model: expect.any(String),
      hasApiKey: { openai: true, anthropic: false },
      database: "backquery_db",
    });
    expect(res.text).not.toContain("sk-secret");
  });

  it("reports hasApiKey false when no key is configured", async () => {
    const res = await request(makeApp()).get("/api/settings");
    expect(res.body.hasApiKey).toEqual({ openai: false, anthropic: false });
  });

  it("reports each provider's key separately", async () => {
    const res = await request(makeApp({ apiKeys: { openai: undefined, anthropic: "sk-ant-secret" } })).get("/api/settings");
    expect(res.body.hasApiKey).toEqual({ openai: false, anthropic: true });
    expect(res.text).not.toContain("sk-ant-secret");
  });
});

describe("PUT /api/settings", () => {
  it("rejects an empty body with a 400 error message", async () => {
    const res = await request(makeApp()).put("/api/settings").send({});
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/provider or a model/);
  });

  it("switches provider on its own, bringing back that provider's model", async () => {
    const res = await request(makeApp()).put("/api/settings").send({ provider: "anthropic" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ provider: "anthropic", model: "claude-opus-5-5" });
  });

  it("updates the model", async () => {
    const res = await request(makeApp()).put("/api/settings").send({ model: "m2" });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      provider: "openai",
      model: "m2",
      hasApiKey: { openai: false, anthropic: false },
      database: "backquery_db",
    });
  });

  it("switches the provider and model together", async () => {
    const res = await request(makeApp()).put("/api/settings").send({ provider: "anthropic", model: "claude-opus-5-5" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ provider: "anthropic", model: "claude-opus-5-5" });
  });

  it("refuses to accept an API key", async () => {
    const res = await request(makeApp()).put("/api/settings").send({ model: "m2", apiKey: "sk-new" });
    expect(res.status).toBe(400);
  });
});

describe("/api/items", () => {
  it("rejects a save with an empty query", async () => {
    const res = await request(makeApp()).post("/api/items").send({ ...record, query: "" });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/query/);
  });

  it("saves a valid record and returns it with 201", async () => {
    const res = await request(makeApp()).post("/api/items").send(record);
    expect(res.status).toBe(201);
    expect(QaItemSchema.parse(res.body)).toMatchObject(record);
  });

  it("saves where the question came from, and returns it", async () => {
    const generation = makeGenerationRecord();
    const res = await request(makeApp()).post("/api/items").send({ ...record, generation });
    expect(res.status).toBe(201);
    expect(QaItemSchema.parse(res.body).generation).toEqual(generation);
  });

  it("saves a record without generation details as generation: null", async () => {
    const res = await request(makeApp()).post("/api/items").send(record);
    expect(QaItemSchema.parse(res.body).generation).toBeNull();
  });

  it("lists saved records", async () => {
    const app = makeApp();
    await request(app).post("/api/items").send(record);
    const res = await request(app).get("/api/items");
    expect(res.status).toBe(200);
    expect(z.array(QaItemSchema).parse(res.body)).toHaveLength(1);
  });
});

describe("errors", () => {
  it("turns an unexpected failure into a 500 without leaking details", async () => {
    const { logger, entries } = createMemoryLogger();
    const failing = {
      ...createFakeItemsRepo(),
      list: async () => {
        throw new Error("boom");
      },
    };
    const res = await request(makeApp({ items: failing, logger })).get("/api/items");
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "Internal server error" });
    expect(entries()).toContainEqual(
      expect.objectContaining({ level: "error", event: "http.unhandled_error", path: "/api/items", error: "boom" }),
    );
  });

  it("answers malformed JSON with a 400, not a 500", async () => {
    const res = await request(makeApp())
      .post("/api/items")
      .set("Content-Type", "application/json")
      .send("{not json");
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Request body is not valid JSON" });
  });

  it("answers an over-size body with a 413, not a 500", async () => {
    const res = await request(makeApp())
      .post("/api/items")
      .set("Content-Type", "application/json")
      .send(JSON.stringify({ passage: "x".repeat(200_000) }));
    expect(res.status).toBe(413);
    expect(res.body).toEqual({ error: "Request body is too large" });
  });

  it("answers an unknown API route with a 404 in the same error shape", async () => {
    const res = await request(makeApp()).get("/api/nope");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Not found" });
  });
});

describe("POST /api/generate", () => {
  const input = makeQaInput();

  it("asks the user to set OPENAI_API_KEY when there is no key, without calling OpenAI", async () => {
    const generator = createFakeGenerator();
    const res = await request(makeApp({ generator })).post("/api/generate").send(input);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Set OPENAI_API_KEY in .env and restart the server." });
    expect(generator.calls).toHaveLength(0);
  });

  it("rejects a passage over 10,000 characters before calling OpenAI", async () => {
    const generator = createFakeGenerator();
    const res = await request(makeApp({ generator, apiKeys: { ...NO_KEYS, openai: "sk-test" } }))
      .post("/api/generate")
      .send({ ...input, passage: "a".repeat(10001) });
    expect(res.status).toBe(400);
    expect(generator.calls).toHaveLength(0);
  });

  it("returns the generated query, using the env key and the saved model", async () => {
    const generator = createFakeGenerator(async () => makeGenerationResult("Who co-produced Homogenic?"));
    const app = makeApp({ generator, apiKeys: { ...NO_KEYS, openai: "sk-test" }, settings: createFakeSettingsRepo({ model: "m2" }) });
    const res = await request(app).post("/api/generate").send(input);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ query: "Who co-produced Homogenic?", details: makeGenerationDetails() });
    expect(generator.calls[0]?.opts).toEqual({ provider: "openai", apiKey: "sk-test", model: "m2" });
  });

  it("uses the chosen provider's key", async () => {
    const generator = createFakeGenerator();
    const settings = createFakeSettingsRepo({ provider: "anthropic", model: "claude-opus-5-5" });
    const app = makeApp({ generator, settings, apiKeys: { openai: "sk-openai", anthropic: "sk-ant-test" } });
    const res = await request(app).post("/api/generate").send(input);
    expect(res.status).toBe(200);
    expect(generator.calls[0]?.opts).toEqual({ provider: "anthropic", apiKey: "sk-ant-test", model: "claude-opus-5-5" });
  });

  it("asks for ANTHROPIC_API_KEY when Anthropic is chosen and only an OpenAI key is set", async () => {
    const generator = createFakeGenerator();
    const settings = createFakeSettingsRepo({ provider: "anthropic", model: "claude-opus-5-5" });
    const res = await request(makeApp({ generator, settings, apiKeys: { ...NO_KEYS, openai: "sk-openai" } }))
      .post("/api/generate")
      .send(input);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Set ANTHROPIC_API_KEY in .env and restart the server." });
    expect(generator.calls).toHaveLength(0);
  });

  it("turns an OpenAI failure into a readable 502 that never contains the key", async () => {
    const generator = createFakeGenerator(async () => {
      throw new LlmError("OpenAI rejected the API key");
    });
    const res = await request(makeApp({ generator, apiKeys: { ...NO_KEYS, openai: "sk-secret-key" } }))
      .post("/api/generate")
      .send(input);
    expect(res.status).toBe(502);
    expect(res.body).toEqual({ error: "OpenAI rejected the API key" });
    expect(res.text).not.toContain("sk-secret-key");
  });
});

describe("GET /api/items.csv", () => {
  it("downloads the collection as a UTF-8 CSV with a BOM so Excel reads accents correctly", async () => {
    const app = makeApp();
    const passage = 'Björk said "hi", then\nleft';
    await request(app).post("/api/items").send({ ...record, passage });
    const res = await request(app).get("/api/items.csv");

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/^text\/csv; charset=utf-8/);
    expect(res.headers["content-disposition"]).toMatch(/^attachment; filename="?backquery-\d{4}-\d{2}-\d{2}\.csv"?$/);
    expect(res.text.charCodeAt(0)).toBe(0xfeff);
    expect(res.text).toContain(
      "id,artist,topic,passage,query,createdAt,edited,generatedQuery,provider,model,inputTokens,outputTokens,reasoningTokens,durationMs,batch,passage_id,source_url\r\n",
    );
    expect(res.text).toContain('"Björk said ""hi"", then\nleft"');
  });

  it("a record saved from a batch row ends with the row's passage_id and source_url", () => {
    const item = makeQaItem({ batchName: "Lote 1", passageId: "p-1", sourceUrl: "https://example.com/a" });
    expect(toCsvRow(item)).toMatchObject({ batch: "Lote 1", passage_id: "p-1", source_url: "https://example.com/a" });
    expect(toCsvRow(makeQaItem())).toMatchObject({ batch: null, passage_id: null, source_url: null });
  });

  it("adds where each question came from, and whether it was edited", async () => {
    const app = makeApp();
    const generation = makeGenerationRecord({ generatedQuery: "When was Homogenic released, and by whom?" });
    await request(app).post("/api/items").send({ ...record, generation });
    await request(app)
      .post("/api/items")
      .send({ ...record, query: "Unedited?", generation: { ...generation, generatedQuery: "Unedited?" } });
    await request(app).post("/api/items").send(record);
    const lines = (await request(app).get("/api/items.csv")).text.split("\r\n");

    // Newest first: no generation details (8 empty cells), then unedited, then edited. Last, the (empty) batch.
    expect(lines[1]).toMatch(/,,,,,,,,,,,$/);
    expect(lines[2]).toMatch(/,no,Unedited\?,openai,gpt-5\.6-luna,212,15,0,950,,,$/);
    expect(lines[3]).toMatch(/,yes,"When was Homogenic released, and by whom\?",openai,gpt-5\.6-luna,212,15,0,950,,,$/);
  });
});

describe("GET /api/items.jsonl", () => {
  /** The download's lines, each parsed. Every line must be valid JSON on its own. */
  async function jsonLines(app: ReturnType<typeof makeApp>) {
    const res = await request(app).get("/api/items.jsonl");
    expect(res.status).toBe(200);
    expect(res.text.endsWith("\n")).toBe(true);
    return res.text.trimEnd().split("\n").map((line): unknown => JSON.parse(line));
  }

  it("downloads one JSON object per line, with the CSV's fields in the same order", async () => {
    const app = makeApp();
    const passage = 'Björk said "hi", then\nleft';
    await request(app).post("/api/items").send({ ...record, passage });
    const res = await request(app).get("/api/items.jsonl");

    expect(res.headers["content-type"]).toMatch(/^application\/x-ndjson; charset=utf-8/);
    expect(res.headers["content-disposition"]).toMatch(/^attachment; filename="?backquery-\d{4}-\d{2}-\d{2}\.jsonl"?$/);
    expect(res.text.charCodeAt(0)).toBe("{".charCodeAt(0)); // no byte-order mark: JSON tools don't want one

    const [first] = await jsonLines(app);
    expect(Object.keys(z.record(z.string(), z.unknown()).parse(first))).toEqual(["id","artist","topic","passage","query","createdAt","edited","generatedQuery","provider","model","inputTokens","outputTokens","reasoningTokens","durationMs","batch","passage_id","source_url"]);
    expect(first).toMatchObject({ id: 1, artist: "Björk", passage, query: record.query, edited: null, batch: null, passage_id: null });
  });

  it("keeps numbers as numbers, empty values as null, and edited as true or false", async () => {
    const app = makeApp();
    const generation = makeGenerationRecord({ generatedQuery: "When was Homogenic released, and by whom?" });
    await request(app).post("/api/items").send({ ...record, generation });
    await request(app)
      .post("/api/items")
      .send({ ...record, query: "Unedited?", generation: { ...generation, generatedQuery: "Unedited?" } });

    const [unedited, edited] = await jsonLines(app);
    expect(unedited).toMatchObject({ edited: false, generatedQuery: "Unedited?", inputTokens: 212, durationMs: 950, batch: null });
    expect(edited).toMatchObject({ edited: true, generatedQuery: "When was Homogenic released, and by whom?" });
  });

  it("is empty when nothing is saved", async () => {
    const res = await request(makeApp()).get("/api/items.jsonl");
    expect(res.status).toBe(200);
    expect(res.text).toBe("");
  });
});

describe("Host header check (protection against DNS rebinding)", () => {
  it.each(["localhost:3001", "127.0.0.1:3001", "[::1]:3001", "LOCALHOST"])("allows %s", async (host) => {
    const res = await request(makeApp()).get("/api/items").set("Host", host);
    expect(res.status).toBe(200);
  });

  it("rejects any other host name with a 403 in the usual error shape", async () => {
    const res = await request(makeApp()).get("/api/items").set("Host", "attacker.example:3001");
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: expect.stringMatching(/ALLOWED_HOSTS/) });
  });

  it("rejects before doing any work: no OpenAI call for a rejected host", async () => {
    const generator = createFakeGenerator();
    const res = await request(makeApp({ generator, apiKeys: { ...NO_KEYS, openai: "sk-test" } }))
      .post("/api/generate")
      .set("Host", "attacker.example")
      .send(makeQaInput());
    expect(res.status).toBe(403);
    expect(generator.calls).toHaveLength(0);
  });

  it("allows extra hosts listed in ALLOWED_HOSTS", async () => {
    const res = await request(makeApp({ allowedHosts: ["mybox.local"] }))
      .get("/api/items")
      .set("Host", "mybox.local:3001");
    expect(res.status).toBe(200);
  });
});
