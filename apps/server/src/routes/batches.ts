import { CreateBatchRequestSchema, SaveItemRequestSchema, type BatchRow } from "@backquery/shared";
import { Router } from "express";
import { z } from "zod";
import type { AppDeps } from "../app";
import { HttpError, validate } from "../http/errors";
import { BatchNameTakenError } from "../repos/batches";
import { CSV_COLUMNS, sendCsv, sendJsonl, toCsvRow, type CsvRow } from "./items";

/** An uploaded batch can be far bigger than one record: up to 2,000 rows of passages. */
export const BATCH_BODY_LIMIT = "25mb";

/** A whole number from 1 up, from a URL path segment like "12". Anything else answers 404 with `notFound`. */
const PositiveIntParam = z.string().regex(/^[1-9]\d{0,8}$/).transform(Number);

function param(value: string | undefined, notFound: string): number {
  const parsed = PositiveIntParam.safeParse(value);
  if (!parsed.success) throw new HttpError(404, notFound);
  return parsed.data;
}

/** One export line: unfinished rows have only the uploaded fields, everything else blank. */
type ExportRow = { [K in keyof CsvRow]: CsvRow[K] | null };

function toExportRow(row: BatchRow, batchName: string): ExportRow {
  if (row.item !== null) return toCsvRow(row.item);
  return {
    id: null,
    artist: row.artist,
    topic: row.topic,
    passage: row.passage,
    query: null,
    createdAt: null,
    edited: null,
    generatedQuery: null,
    provider: null,
    model: null,
    inputTokens: null,
    outputTokens: null,
    reasoningTokens: null,
    durationMs: null,
    batch: batchName,
    passage_id: row.passageId,
    source_url: row.sourceUrl,
  };
}

/** Windows refuses these as file names, with or without an extension. */
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i;

/**
 * The export's file name: the batch name with characters Windows doesn't allow in file names
 * replaced by "_", and without trailing dots or spaces (Windows drops them).
 */
export function batchFileName(name: string, extension: "csv" | "jsonl" = "csv"): string {
  const safe = name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").replace(/[. ]+$/, "").trim();
  if (safe === "") return `batch.${extension}`;
  return `${RESERVED.test(safe) ? `_${safe}` : safe}.${extension}`;
}

export function batchesRouter(deps: Pick<AppDeps, "batches">): Router {
  const router = Router();

  router.get("/", async (_req, res) => {
    res.json(await deps.batches.list());
  });

  router.post("/", async (req, res) => {
    const input = validate(CreateBatchRequestSchema, req.body);
    try {
      res.status(201).json(await deps.batches.create(input));
    } catch (err) {
      if (err instanceof BatchNameTakenError) throw new HttpError(409, err.message);
      throw err;
    }
  });

  router.get("/:id", async (req, res) => {
    const batch = await deps.batches.get(param(req.params.id, "Batch not found"));
    if (!batch) throw new HttpError(404, "Batch not found");
    res.json(batch);
  });

  router.delete("/:id", async (req, res) => {
    const removed = await deps.batches.remove(param(req.params.id, "Batch not found"));
    if (!removed) throw new HttpError(404, "Batch not found");
    res.status(204).end();
  });

  router.put("/:id/rows/:position/item", async (req, res) => {
    const id = param(req.params.id, "Batch not found");
    const position = param(req.params.position, "Row not found");
    const input = validate(SaveItemRequestSchema, req.body);
    const item = await deps.batches.saveRow(id, position, input);
    if (!item) throw new HttpError(404, "Row not found");
    res.json(item);
  });

  router.get("/:id/export.csv", async (req, res) => {
    const batch = await deps.batches.get(param(req.params.id, "Batch not found"));
    if (!batch) throw new HttpError(404, "Batch not found");
    sendCsv(res, batchFileName(batch.name), batch.rows.map((row) => toExportRow(row, batch.name)), CSV_COLUMNS);
  });

  router.get("/:id/export.jsonl", async (req, res) => {
    const batch = await deps.batches.get(param(req.params.id, "Batch not found"));
    if (!batch) throw new HttpError(404, "Batch not found");
    const rows = batch.rows.map((row) => toExportRow(row, batch.name));
    sendJsonl(res, batchFileName(batch.name, "jsonl"), rows, CSV_COLUMNS);
  });

  return router;
}
