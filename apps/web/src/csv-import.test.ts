import { LIMITS } from "@backquery/shared";
import { describe, expect, it } from "vitest";
import { decodeCsv, NOT_UTF8, parseCsv, readBatchCsv } from "./csv-import";

const utf8 = (text: string) => new TextEncoder().encode(text);

describe("parseCsv", () => {
  it("splits rows and fields", () => {
    expect(parseCsv("a,b\r\nc,d\r\n", ",")).toEqual([
      ["a", "b"],
      ["c", "d"],
    ]);
  });

  it("handles quoted fields with commas, doubled quotes, and line breaks", () => {
    expect(parseCsv('x,"Hola, ""mundo""\nadiós"\n', ",")).toEqual([["x", 'Hola, "mundo"\nadiós']]);
  });

  it("keeps empty fields and a last line without a line break", () => {
    expect(parseCsv("a,,c\n,b,", ",")).toEqual([
      ["a", "", "c"],
      ["", "b", ""],
    ]);
  });

  it("uses the delimiter it's given", () => {
    expect(parseCsv("a;b,c\n", ";")).toEqual([["a", "b,c"]]);
  });
});

describe("decodeCsv", () => {
  it("reads UTF-8 and drops a byte-order mark", () => {
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...utf8("año")]);
    expect(decodeCsv(bytes)).toEqual({ ok: true, text: "año" });
  });

  it("refuses a file Excel saved in its older Windows format, and says how to fix it", () => {
    // "año" in Windows-1252: ñ is the single byte 0xF1, which isn't valid UTF-8.
    const result = decodeCsv(new Uint8Array([0x61, 0xf1, 0x6f]));
    expect(result).toEqual({ ok: false, error: NOT_UTF8 });
    expect(NOT_UTF8).toMatch(/CSV UTF-8/);
    expect(NOT_UTF8).toMatch(/If you're using Excel to export the CSV/);
  });
});

describe("readBatchCsv", () => {
  it("reads artist, topic and passage, in any column order and any capitals", () => {
    const result = readBatchCsv("Passage,ARTIST,topic\nSalió en 2022.,Rosalía,Motomami\n");
    expect(result).toEqual({
      ok: true,
      rows: [{ artist: "Rosalía", topic: "Motomami", passage: "Salió en 2022.", passageId: null, sourceUrl: null }],
      problems: [],
      ignoredColumns: [],
      blankRows: 0,
    });
  });

  it("ignores extra columns and says which", () => {
    const result = readBatchCsv("id,artist,topic,passage,notes\n1,A,T,P,x\n");
    expect(result.ok && result.ignoredColumns).toEqual(["id", "notes"]);
    expect(result.ok && result.rows).toEqual([{ artist: "A", topic: "T", passage: "P", passageId: null, sourceUrl: null }]);
  });

  it("reads the optional passage_id and source_url columns, in any capitals, without showing them as ignored", () => {
    const result = readBatchCsv(
      "Passage_ID,artist,topic,passage,SOURCE_URL\n4f1c9a2e-0b7d-4c3e-9a51-2d6f8e7b1c00,A,T,P,https://example.com/a\n,B,T,P,\n",
    );
    expect(result.ok && result.ignoredColumns).toEqual([]);
    expect(result.ok && result.rows).toEqual([
      { artist: "A", topic: "T", passage: "P", passageId: "4f1c9a2e-0b7d-4c3e-9a51-2d6f8e7b1c00", sourceUrl: "https://example.com/a" },
      { artist: "B", topic: "T", passage: "P", passageId: null, sourceUrl: null },
    ]);
  });

  it("lists a too-long passage_id or source_url by its spreadsheet row", () => {
    const id = "a".repeat(LIMITS.passageId + 1);
    const url = "a".repeat(LIMITS.sourceUrl + 1);
    const result = readBatchCsv(`artist,topic,passage,passage_id,source_url\nA,T,P,${id},x\nB,T,P,7,${url}\n`);
    expect(result.ok && result.problems).toEqual([
      `Row 2: passage_id is longer than ${LIMITS.passageId.toLocaleString()} characters.`,
      `Row 3: source_url is longer than ${LIMITS.sourceUrl.toLocaleString()} characters.`,
    ]);
  });

  it("accepts semicolons, which Excel uses in Spanish-language settings", () => {
    const result = readBatchCsv("artist;topic;passage\nA;T;Uno, dos\n");
    expect(result.ok && result.rows).toEqual([{ artist: "A", topic: "T", passage: "Uno, dos", passageId: null, sourceUrl: null }]);
  });

  it("skips blank rows and counts them", () => {
    const result = readBatchCsv("artist,topic,passage\nA,T,P\n,,\n\nB,T,P\n");
    expect(result.ok && result.rows.map((r) => r.artist)).toEqual(["A", "B"]);
    expect(result.ok && result.blankRows).toBe(2);
  });

  it("lists rows with a missing or too-long field, by their spreadsheet row number", () => {
    const long = "a".repeat(LIMITS.passage + 1);
    const result = readBatchCsv(`artist,topic,passage\nA,T,P\nB,,P\n"C","T","${long}"\n`);
    expect(result.ok && result.problems).toEqual([
      "Row 3: topic is empty.",
      `Row 4: passage is longer than ${LIMITS.passage.toLocaleString()} characters.`,
    ]);
  });

  it("counts a quoted line break as part of one spreadsheet row", () => {
    const result = readBatchCsv('artist,topic,passage\nA,T,"one\ntwo"\nB,,P\n');
    expect(result.ok && result.problems).toEqual(["Row 3: topic is empty."]);
  });

  it("says which required columns are missing", () => {
    expect(readBatchCsv("artist,passage\nA,P\n")).toEqual({
      ok: false,
      error: "The first row must name the columns artist, topic and passage. Missing: topic.",
    });
  });

  it("refuses a file with no data rows", () => {
    expect(readBatchCsv("artist,topic,passage\n")).toEqual({ ok: false, error: "The file has no rows below the header." });
    expect(readBatchCsv("")).toEqual({ ok: false, error: "The file is empty." });
  });

  it("refuses more rows than one batch can hold", () => {
    const body = "A,T,P\n".repeat(LIMITS.batchRows + 1);
    const result = readBatchCsv(`artist,topic,passage\n${body}`);
    expect(result).toEqual({
      ok: false,
      error: `The file has ${(LIMITS.batchRows + 1).toLocaleString()} rows; a batch can hold ${LIMITS.batchRows.toLocaleString()}. Split it into smaller files.`,
    });
  });
});
