import { SaveItemRequestSchema, type QaItem } from "@backquery/shared";
import { Router, type RequestHandler, type Response } from "express";
import type { AppDeps } from "../app";
import { toCsv } from "../csv";
import { toJsonl } from "../jsonl";
import { validate } from "../http/errors";

/** One CSV line: the record's own fields plus its generation details, flattened into columns. */
export type CsvRow = Omit<QaItem, "generation" | "batchName" | "passageId" | "sourceUrl"> & {
  /** "yes" or "no", or empty when there are no generation details to compare with. */
  edited: "yes" | "no" | null;
  generatedQuery: string | null;
  provider: string | null;
  model: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  reasoningTokens: number | null;
  durationMs: number | null;
  /** The batch the record was saved from. Last, so the columns before it keep their old places. */
  batch: string | null;
  /** From the batch row the record was saved from, named as ML datasets usually name them. */
  passage_id: string | null;
  source_url: string | null;
};

export function toCsvRow({ generation: g, batchName, passageId, sourceUrl, ...item }: QaItem): CsvRow {
  return {
    ...item,
    batch: batchName,
    passage_id: passageId,
    source_url: sourceUrl,
    edited: g === null ? null : g.generatedQuery === item.query ? "no" : "yes",
    generatedQuery: g?.generatedQuery ?? null,
    provider: g?.provider ?? null,
    model: g?.model ?? null,
    inputTokens: g?.inputTokens ?? null,
    outputTokens: g?.outputTokens ?? null,
    reasoningTokens: g?.reasoningTokens ?? null,
    durationMs: g?.durationMs ?? null,
  };
}

/** Columns in the CSV export, in order. Each must be a key of CsvRow; the compiler checks. */
export const CSV_COLUMNS = [
  "id",
  "artist",
  "topic",
  "passage",
  "query",
  "createdAt",
  "edited",
  "generatedQuery",
  "provider",
  "model",
  "inputTokens",
  "outputTokens",
  "reasoningTokens",
  "durationMs",
  "batch",
  "passage_id",
  "source_url",
] as const;

/**
 * Send rows as a CSV download named `fileName`.
 * Starts with a UTF-8 byte-order mark (U+FEFF) so Excel opens accented text (e.g. "Björk") correctly.
 */
export function sendCsv<T extends Record<string, unknown>>(
  res: Response,
  fileName: string,
  rows: readonly T[],
  columns: readonly (keyof T & string)[],
): void {
  res
    .type("text/csv; charset=utf-8")
    .attachment(fileName)
    .send(String.fromCharCode(0xfeff) + toCsv(rows, columns));
}

/**
 * Send rows as a JSON Lines download named `fileName`: the CSV's fields, as JSON values.
 * `edited` becomes true or false (the CSV's "yes"/"no" are there for spreadsheets). No byte-order mark:
 * JSON tools don't expect one.
 */
export function sendJsonl<T extends { edited: "yes" | "no" | null }>(
  res: Response,
  fileName: string,
  rows: readonly T[],
  columns: readonly (keyof T & string)[],
): void {
  const json = rows.map((row) => ({ ...row, edited: row.edited === null ? null : row.edited === "yes" }));
  // attachment() first: it sets a type from the file extension, which the line after replaces.
  res
    .attachment(fileName)
    .type("application/x-ndjson; charset=utf-8")
    .send(toJsonl(json, columns));
}

/** Today's date as YYYY-MM-DD, for the collection's file names. */
const today = () => new Date().toISOString().slice(0, 10);

/** GET /api/items.csv: the whole collection as a download. */
export function itemsCsvHandler(deps: Pick<AppDeps, "items">): RequestHandler {
  return async (_req, res) => {
    const items = await deps.items.list();
    sendCsv(res, `backquery-${today()}.csv`, items.map(toCsvRow), CSV_COLUMNS);
  };
}

/** GET /api/items.jsonl: the whole collection as JSON Lines, one record per line. */
export function itemsJsonlHandler(deps: Pick<AppDeps, "items">): RequestHandler {
  return async (_req, res) => {
    const items = await deps.items.list();
    sendJsonl(res, `backquery-${today()}.jsonl`, items.map(toCsvRow), CSV_COLUMNS);
  };
}

export function itemsRouter(deps: Pick<AppDeps, "items">): Router {
  const router = Router();

  router.get("/", async (_req, res) => {
    res.json(await deps.items.list());
  });

  router.post("/", async (req, res) => {
    const input = validate(SaveItemRequestSchema, req.body);
    res.status(201).json(await deps.items.create(input));
  });

  return router;
}
