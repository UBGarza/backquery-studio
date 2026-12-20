import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ApiError,
  createBatch,
  deleteBatch,
  generateQuery,
  getSettings,
  listBatches,
  saveBatchRow,
  saveItem,
  updateSettings,
} from "./api";
import { makeGenerated } from "./test-factories";

/** Make the next fetch call answer with this status and body. */
function respondWith(status: number, body: unknown, contentType = "application/json") {
  const fetchMock = vi.fn(async () =>
    new Response(typeof body === "string" ? body : JSON.stringify(body), {
      status,
      headers: { "Content-Type": contentType },
    }),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

const input = { artist: "Björk", topic: "Homogenic", passage: "Released in 1997." };

describe("generateQuery", () => {
  it("returns the question and the generation details on success", async () => {
    const body = makeGenerated("When was Homogenic released?");
    respondWith(200, body);
    expect(await generateQuery(input)).toEqual(body);
  });

  it("POSTs the input as JSON to /api/generate", async () => {
    const fetchMock = respondWith(200, makeGenerated("Q?"));
    await generateQuery(input);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/generate",
      expect.objectContaining({ method: "POST", body: JSON.stringify(input) }),
    );
  });

  it("turns a server error into an ApiError with the server's message and status", async () => {
    respondWith(400, { error: "Set OPENAI_API_KEY in .env and restart the server." });
    const err: unknown = await generateQuery(input).catch((e: unknown) => e);
    if (!(err instanceof ApiError)) throw new Error("expected an ApiError");
    expect(err.status).toBe(400);
    expect(err.message).toBe("Set OPENAI_API_KEY in .env and restart the server.");
  });

  it("rejects a 200 response whose body doesn't match the expected shape", async () => {
    respondWith(200, { answer: "wrong field" });
    await expect(generateQuery(input)).rejects.toThrow(ApiError);
  });

  it("explains a non-JSON error, e.g. when the API server isn't running", async () => {
    respondWith(502, "<html>Bad Gateway</html>", "text/html");
    await expect(generateQuery(input)).rejects.toThrow(/server.*not running|HTTP 502/i);
  });
});

describe("other endpoints", () => {
  it("getSettings returns the settings status", async () => {
    const status = { provider: "openai", model: "gpt-5.6-luna", hasApiKey: { openai: true, anthropic: false }, database: "backquery_db" };
    respondWith(200, status);
    expect(await getSettings()).toEqual(status);
  });

  it("updateSettings PUTs the model", async () => {
    const fetchMock = respondWith(200, { provider: "openai", model: "m2", hasApiKey: { openai: true, anthropic: false }, database: "backquery_db" });
    await updateSettings({ model: "m2" });
    expect(fetchMock).toHaveBeenCalledWith("/api/settings", expect.objectContaining({ method: "PUT" }));
  });

  it("saveItem returns the saved item", async () => {
    const saved = { ...input, query: "Q?", generation: null, id: 7, createdAt: "2026-12-08T10:00:00.000Z", batchName: null, passageId: null, sourceUrl: null };
    respondWith(201, saved);
    expect(await saveItem({ ...input, query: "Q?", generation: null })).toEqual(saved);
  });
});

describe("batches", () => {
  const summary = { id: 3, name: "Lote 1", createdAt: "2026-12-14T10:00:00.000Z", total: 2, done: 0 };

  it("listBatches returns the batch list", async () => {
    respondWith(200, [summary]);
    expect(await listBatches()).toEqual([summary]);
  });

  it("createBatch POSTs the name and rows", async () => {
    const fetchMock = respondWith(201, summary);
    const row = { ...input, passageId: null, sourceUrl: null };
    const req = { name: "Lote 1", rows: [row, row] };
    expect(await createBatch(req)).toEqual(summary);
    expect(fetchMock).toHaveBeenCalledWith("/api/batches", expect.objectContaining({ method: "POST", body: JSON.stringify(req) }));
  });

  it("createBatch passes on the server's message for a name that's taken", async () => {
    respondWith(409, { error: 'A batch named "Lote 1" already exists. Choose another name.' });
    await expect(createBatch({ name: "Lote 1", rows: [{ ...input, passageId: null, sourceUrl: null }] })).rejects.toMatchObject({ status: 409, message: /already exists/ });
  });

  it("deleteBatch accepts the empty 204 answer", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(deleteBatch(3)).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledWith("/api/batches/3", { method: "DELETE" });
  });

  it("saveBatchRow PUTs the record to the row", async () => {
    const saved = { ...input, query: "Q?", generation: null, id: 7, createdAt: "2026-12-08T10:00:00.000Z", batchName: "Lote 1", passageId: null, sourceUrl: null };
    const fetchMock = respondWith(200, saved);
    expect(await saveBatchRow(3, 2, { ...input, query: "Q?", generation: null })).toEqual(saved);
    expect(fetchMock).toHaveBeenCalledWith("/api/batches/3/rows/2/item", expect.objectContaining({ method: "PUT" }));
  });
});
