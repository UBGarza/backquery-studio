import { BatchDetailSchema, BatchSummarySchema, QaItemSchema } from "@backquery/shared";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { makeGenerationRecord, makeQaInput } from "../../test/factories";
import {
  createFakeBatchesRepo,
  createFakeGenerator,
  createFakeItemsRepo,
  createFakeSettingsRepo,
} from "../../test/fakes";
import { createMemoryLogger } from "../../test/memory-logger";
import { createApp } from "../app";
import { batchFileName } from "./batches";

function makeApp() {
  return createApp({
    items: createFakeItemsRepo(),
    settings: createFakeSettingsRepo(),
    batches: createFakeBatchesRepo(),
    generator: createFakeGenerator(),
    apiKeys: { openai: undefined, anthropic: undefined },
    logger: createMemoryLogger().logger,
    allowedHosts: [],
    databaseName: "backquery_db",
  });
}

const rows = [
  makeQaInput({ artist: "Rosalía", topic: "Motomami", passage: "Motomami salió en 2022, con \"Saoko\"." }),
  makeQaInput({ artist: "Björk", topic: "Homogenic", passage: "Homogenic, 1997." }),
  makeQaInput({ artist: "Shakira", topic: "Pies descalzos", passage: "Pies descalzos, 1995." }),
];
const saved = { ...rows[1], query: "¿Cuándo salió Homogenic?" };

async function withBatch(name = "Lote 1") {
  const app = makeApp();
  const res = await request(app).post("/api/batches").send({ name, rows });
  return { app, id: BatchSummarySchema.parse(res.body).id };
}

describe("POST /api/batches", () => {
  it("creates a batch and returns its summary", async () => {
    const res = await request(makeApp()).post("/api/batches").send({ name: " Lote 1 ", rows });
    expect(res.status).toBe(201);
    expect(BatchSummarySchema.parse(res.body)).toMatchObject({ name: "Lote 1", total: 3, done: 0 });
  });

  it("says which row is invalid", async () => {
    const res = await request(makeApp())
      .post("/api/batches")
      .send({ name: "b", rows: [rows[0], { ...rows[1], passage: "" }] });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/rows\.1\.passage/);
  });

  it("refuses a name that's already used with a 409", async () => {
    const { app } = await withBatch("Lote 1");
    const res = await request(app).post("/api/batches").send({ name: "lote 1", rows });
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/already exists/);
  });

  it("accepts a batch far bigger than the usual 100 kB request limit", async () => {
    const big = Array.from({ length: 200 }, () => makeQaInput({ passage: "a".repeat(9000) }));
    const res = await request(makeApp()).post("/api/batches").send({ name: "Big", rows: big });
    expect(res.status).toBe(201);
    expect(res.body.total).toBe(200);
  });

  it("other routes keep the 100 kB limit", async () => {
    const res = await request(makeApp())
      .post("/api/items")
      .send({ ...saved, passage: "a".repeat(200_000) });
    expect(res.status).toBe(413);
  });
});

describe("GET /api/batches and /api/batches/:id", () => {
  it("lists batches with their progress", async () => {
    const { app } = await withBatch();
    const res = await request(app).get("/api/batches");
    expect(res.status).toBe(200);
    expect(res.body).toEqual([expect.objectContaining({ name: "Lote 1", total: 3, done: 0 })]);
  });

  it("returns a batch with its rows in file order", async () => {
    const { app, id } = await withBatch();
    const res = await request(app).get(`/api/batches/${id}`);
    expect(res.status).toBe(200);
    expect(BatchDetailSchema.parse(res.body).rows.map((r) => r.artist)).toEqual(["Rosalía", "Björk", "Shakira"]);
  });

  it.each(["999", "abc", "0", "1.5"])("answers 404 for batch %s", async (id) => {
    const { app } = await withBatch();
    const res = await request(app).get(`/api/batches/${id}`);
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Batch not found" });
  });
});

describe("PUT /api/batches/:id/rows/:position/item", () => {
  it("saves the row's record and marks the row done", async () => {
    const { app, id } = await withBatch();
    const res = await request(app).put(`/api/batches/${id}/rows/2/item`).send(saved);
    expect(res.status).toBe(200);
    expect(QaItemSchema.parse(res.body)).toMatchObject({ query: "¿Cuándo salió Homogenic?", batchName: "Lote 1" });

    const detail = BatchDetailSchema.parse((await request(app).get(`/api/batches/${id}`)).body);
    expect(detail.done).toBe(1);
    expect(detail.rows[1]?.item?.id).toBe(res.body.id);
  });

  it("validates the record like saving from the form", async () => {
    const { app, id } = await withBatch();
    const res = await request(app)
      .put(`/api/batches/${id}/rows/2/item`)
      .send({ ...saved, query: " " });
    expect(res.status).toBe(400);
  });

  it("answers 404 for a row that doesn't exist", async () => {
    const { app, id } = await withBatch();
    const res = await request(app).put(`/api/batches/${id}/rows/4/item`).send(saved);
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Row not found" });
  });
});

describe("DELETE /api/batches/:id", () => {
  it("deletes the batch, then answers 404", async () => {
    const { app, id } = await withBatch();
    expect((await request(app).delete(`/api/batches/${id}`)).status).toBe(204);
    expect((await request(app).delete(`/api/batches/${id}`)).status).toBe(404);
    expect((await request(app).get("/api/batches")).body).toEqual([]);
  });
});

describe("GET /api/batches/:id/export.csv", () => {
  it("downloads every row in file order, named after the batch, with a blank query for unfinished rows", async () => {
    const { app, id } = await withBatch("Lote de Rosalía");
    const generation = makeGenerationRecord({ generatedQuery: "¿Cuándo salió Homogenic?" });
    await request(app)
      .put(`/api/batches/${id}/rows/2/item`)
      .send({ ...saved, generation });

    const res = await request(app).get(`/api/batches/${id}/export.csv`);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/^text\/csv; charset=utf-8/);
    expect(res.headers["content-disposition"]).toContain(`filename*=UTF-8''Lote%20de%20Rosal%C3%ADa.csv`);
    expect(res.text.charCodeAt(0)).toBe(0xfeff);

    const lines = res.text.slice(1).split("\r\n");
    expect(lines[0]).toBe(
      "id,artist,topic,passage,query,createdAt,edited,generatedQuery,provider,model,inputTokens,outputTokens,reasoningTokens,durationMs,batch,passage_id,source_url",
    );
    expect(lines[1]).toBe(',Rosalía,Motomami,"Motomami salió en 2022, con ""Saoko"".",,,,,,,,,,,Lote de Rosalía,,');
    expect(lines[2]).toMatch(/^1,Björk,Homogenic,"Homogenic, 1997\.",¿Cuándo salió Homogenic\?,\S+,no,.*,Lote de Rosalía,,$/);
    expect(lines[3]).toBe(",Shakira,Pies descalzos,\"Pies descalzos, 1995.\",,,,,,,,,,,Lote de Rosalía,,");
    expect(lines).toHaveLength(5); // header, 3 rows, and the empty string after the last CRLF
  });

  it("ends each line with the row's passage_id and source_url, saved or not", async () => {
    const app = makeApp();
    const tagged = [
      { ...rows[0], passageId: "row-17", sourceUrl: "https://example.com/a,b" },
      { ...rows[1], passageId: "row-18" },
    ];
    const created = await request(app).post("/api/batches").send({ name: "Lote 2", rows: tagged });
    const id = BatchSummarySchema.parse(created.body).id;
    await request(app).put(`/api/batches/${id}/rows/1/item`).send({ ...rows[0], query: "¿Cuándo salió Motomami?" });

    const lines = (await request(app).get(`/api/batches/${id}/export.csv`)).text.slice(1).split("\r\n");
    expect(lines[1]).toMatch(/^1,Rosalía,.*,Lote 2,row-17,"https:\/\/example\.com\/a,b"$/);
    expect(lines[2]).toMatch(/^,Björk,.*,Lote 2,row-18,$/);
  });

  it("answers 404 for a batch that doesn't exist", async () => {
    const res = await request(makeApp()).get("/api/batches/5/export.csv");
    expect(res.status).toBe(404);
  });
});

describe("GET /api/batches/:id/export.jsonl", () => {
  it("downloads every row in file order, named after the batch, with null for what isn't saved yet", async () => {
    const { app, id } = await withBatch("Lote de Rosalía");
    await request(app).put(`/api/batches/${id}/rows/2/item`).send(saved);

    const res = await request(app).get(`/api/batches/${id}/export.jsonl`);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/^application\/x-ndjson; charset=utf-8/);
    expect(res.headers["content-disposition"]).toContain(`filename*=UTF-8''Lote%20de%20Rosal%C3%ADa.jsonl`);

    const lines = res.text.trimEnd().split("\n").map((line): unknown => JSON.parse(line));
    expect(lines).toHaveLength(3);
    expect(lines[0]).toMatchObject({ id: null, artist: "Rosalía", passage: 'Motomami salió en 2022, con "Saoko".', query: null, batch: "Lote de Rosalía" });
    expect(lines[1]).toMatchObject({ id: 1, artist: "Björk", query: "¿Cuándo salió Homogenic?", batch: "Lote de Rosalía" });
    expect(lines[2]).toMatchObject({ artist: "Shakira", query: null, passage_id: null, source_url: null });
  });

  it("answers 404 for a batch that doesn't exist", async () => {
    const res = await request(makeApp()).get("/api/batches/5/export.jsonl");
    expect(res.status).toBe(404);
  });
});

describe("batchFileName", () => {
  it.each([
    ["Lote 1", "Lote 1.csv"],
    ["Canciones: 2026/12", "Canciones_ 2026_12.csv"],
    ['a<b>c"d\\e|f?g*h', "a_b_c_d_e_f_g_h.csv"],
    ["ends with dots...", "ends with dots.csv"],
    ["CON", "_CON.csv"],
    ["...", "batch.csv"],
  ])("%s → %s", (name, file) => {
    expect(batchFileName(name)).toBe(file);
  });

  it("uses the extension it's given", () => {
    expect(batchFileName("Lote 1", "jsonl")).toBe("Lote 1.jsonl");
    expect(batchFileName("...", "jsonl")).toBe("batch.jsonl");
  });
});
