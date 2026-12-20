import { describe, expect, it } from "vitest";
import { BatchDetailSchema, BatchSummarySchema, CreateBatchRequestSchema, LIMITS } from "./schemas";

const row = { artist: "Björk", topic: "Homogenic", passage: "Homogenic se publicó en 1997." };

describe("CreateBatchRequestSchema", () => {
  it("trims the name and every field, and keeps accented text", () => {
    const parsed = CreateBatchRequestSchema.parse({ name: "  Lote 1 ", rows: [{ ...row, artist: " Björk " }] });
    expect(parsed).toEqual({ name: "Lote 1", rows: [{ ...row, passageId: null, sourceUrl: null }] });
  });

  it("requires a name", () => {
    expect(CreateBatchRequestSchema.safeParse({ name: "  ", rows: [row] }).success).toBe(false);
  });

  it("limits the name length", () => {
    const name = "a".repeat(LIMITS.batchName + 1);
    expect(CreateBatchRequestSchema.safeParse({ name, rows: [row] }).success).toBe(false);
  });

  it("requires at least one row and at most the row limit", () => {
    expect(CreateBatchRequestSchema.safeParse({ name: "b", rows: [] }).success).toBe(false);
    const tooMany = Array.from({ length: LIMITS.batchRows + 1 }, () => row);
    expect(CreateBatchRequestSchema.safeParse({ name: "b", rows: tooMany }).success).toBe(false);
  });

  it("rejects a row with an empty field and says which row", () => {
    const result = CreateBatchRequestSchema.safeParse({ name: "b", rows: [row, { ...row, passage: " " }] });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["rows", 1, "passage"]);
  });

  it("keeps an optional passage_id and source_url, trimmed; blank or missing becomes null", () => {
    const parsed = CreateBatchRequestSchema.parse({
      name: "b",
      rows: [
        { ...row, passageId: " 4f1c9a2e-0b7d-4c3e-9a51-2d6f8e7b1c00 ", sourceUrl: " https://example.com/a?b=1 " },
        { ...row, passageId: "", sourceUrl: "   " },
        { ...row, passageId: null, sourceUrl: null },
        row,
      ],
    });
    expect(parsed.rows.map((r) => [r.passageId, r.sourceUrl])).toEqual([
      ["4f1c9a2e-0b7d-4c3e-9a51-2d6f8e7b1c00", "https://example.com/a?b=1"],
      [null, null],
      [null, null],
      [null, null],
    ]);
  });

  it("passage_id and source_url take any text, up to a length limit", () => {
    const ok = { ...row, passageId: "17", sourceUrl: "Rolling Stone, May 2026, p. 12" };
    expect(CreateBatchRequestSchema.safeParse({ name: "b", rows: [ok] }).success).toBe(true);
    const longId = { ...row, passageId: "a".repeat(LIMITS.passageId + 1) };
    expect(CreateBatchRequestSchema.safeParse({ name: "b", rows: [longId] }).success).toBe(false);
    const longUrl = { ...row, sourceUrl: "a".repeat(LIMITS.sourceUrl + 1) };
    expect(CreateBatchRequestSchema.safeParse({ name: "b", rows: [longUrl] }).success).toBe(false);
  });

  it("rejects fields it doesn't know", () => {
    expect(CreateBatchRequestSchema.safeParse({ name: "b", rows: [row], id: 4 }).success).toBe(false);
  });
});

describe("Batch responses", () => {
  const summary = { id: 1, name: "Lote 1", createdAt: "2026-12-14T10:00:00.000Z", total: 2, done: 1 };

  it("a summary has the counts the batch list shows", () => {
    expect(BatchSummarySchema.parse(summary)).toEqual(summary);
  });

  it("a detail lists the rows with their saved record, or null", () => {
    const detail = { ...summary, rows: [{ ...row, passageId: null, sourceUrl: null, position: 1, item: null }] };
    expect(BatchDetailSchema.parse(detail)).toEqual(detail);
  });
});
