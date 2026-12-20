import { LIMITS, type BatchRowInput } from "@backquery/shared";

/**
 * Reading a spreadsheet's CSV export in the browser, before anything is sent to the server.
 * The server checks every row again; this is for clear messages that name the spreadsheet row.
 */

/** Shown when the file isn't UTF-8: Excel's plain "CSV" format would turn ñ and á into other letters. */
export const NOT_UTF8 =
  "This file isn't saved as UTF-8, so international characters such as ñ and á would come out wrong. " +
  "If you're using Excel to export the CSV, choose File › Save As, pick “CSV UTF-8 (Comma delimited) (*.csv)”, and upload that file.";

export type Decoded = { ok: true; text: string } | { ok: false; error: string };

/** Bytes → text, refusing anything that isn't valid UTF-8 (a leading byte-order mark is dropped). */
export function decodeCsv(bytes: Uint8Array): Decoded {
  try {
    // fatal: invalid bytes throw instead of quietly becoming "�". ignoreBOM: false drops a leading BOM.
    return { ok: true, text: new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes) };
  } catch {
    return { ok: false, error: NOT_UTF8 };
  }
}

/**
 * RFC 4180 CSV → rows of fields. Quoted fields may hold the delimiter, doubled quotes ("") and
 * line breaks. Accepts \r\n or \n line endings; a last line without a line break still counts.
 */
export function parseCsv(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') {
        quoted = false;
      } else {
        field += c;
      }
    } else if (c === '"') {
      quoted = true;
    } else if (c === delimiter) {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += c;
    }
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/** Comma, unless the header row uses semicolons or tabs instead (Excel in Spanish settings uses ";"). */
function detectDelimiter(text: string): string {
  const header = text.split(/\r?\n/, 1)[0] ?? "";
  const counts = [",", ";", "\t"].map((d) => [d, header.split(d).length - 1] as const);
  const [best] = [...counts].sort((a, b) => b[1] - a[1]);
  return best !== undefined && best[1] > 0 ? best[0] : ",";
}

const FIELDS = ["artist", "topic", "passage"] as const;
type Field = (typeof FIELDS)[number];

/** Optional columns, by their header name: stored and exported with the row, never shown. */
const OPTIONAL = [
  { header: "passage_id", key: "passageId" },
  { header: "source_url", key: "sourceUrl" },
] as const;

export type BatchCsv =
  | {
      ok: true;
      /** Rows ready to upload, trimmed, in file order. */
      rows: BatchRowInput[];
      /** One message per bad field, naming its spreadsheet row. Upload only when this is empty. */
      problems: string[];
      /** Header names that aren't artist, topic, passage, passage_id or source_url. */
      ignoredColumns: string[];
      /** Rows with nothing in them, left out. */
      blankRows: number;
    }
  | { ok: false; error: string };

/** A CSV file's text → the rows of a batch, or why it can't be one. */
export function readBatchCsv(text: string): BatchCsv {
  const [header, ...records] = parseCsv(text, detectDelimiter(text));
  if (header === undefined || header.every((h) => h.trim() === "")) return { ok: false, error: "The file is empty." };

  const names = header.map((h) => h.trim().toLowerCase());
  const missing = FIELDS.filter((f) => !names.includes(f));
  if (missing.length > 0) {
    return {
      ok: false,
      error: `The first row must name the columns artist, topic and passage. Missing: ${missing.join(", ")}.`,
    };
  }
  const column: Record<Field, number> = {
    artist: names.indexOf("artist"),
    topic: names.indexOf("topic"),
    passage: names.indexOf("passage"),
  };
  const optional = OPTIONAL.map((o) => ({ ...o, index: names.indexOf(o.header) }));
  const used = [...Object.values(column), ...optional.map((o) => o.index)];
  const ignoredColumns = header.filter((_, i) => !used.includes(i)).map((h) => h.trim());

  const rows: BatchRowInput[] = [];
  const problems: string[] = [];
  let blankRows = 0;

  records.forEach((record, index) => {
    if (record.every((value) => value.trim() === "")) {
      blankRows++;
      return;
    }
    // The header is spreadsheet row 1, so the first record is row 2.
    const rowNumber = index + 2;
    const row: BatchRowInput = {
      artist: (record[column.artist] ?? "").trim(),
      topic: (record[column.topic] ?? "").trim(),
      passage: (record[column.passage] ?? "").trim(),
      passageId: null,
      sourceUrl: null,
    };
    for (const field of FIELDS) {
      if (row[field] === "") problems.push(`Row ${rowNumber}: ${field} is empty.`);
      else if (row[field].length > LIMITS[field]) {
        problems.push(`Row ${rowNumber}: ${field} is longer than ${LIMITS[field].toLocaleString()} characters.`);
      }
    }
    // Optional: an empty cell, or no such column, means none.
    for (const { header, key, index } of optional) {
      const value = index === -1 ? "" : (record[index] ?? "").trim();
      if (value === "") continue;
      if (value.length > LIMITS[key]) {
        problems.push(`Row ${rowNumber}: ${header} is longer than ${LIMITS[key].toLocaleString()} characters.`);
      }
      row[key] = value;
    }
    rows.push(row);
  });

  if (rows.length === 0) return { ok: false, error: "The file has no rows below the header." };
  if (rows.length > LIMITS.batchRows) {
    return {
      ok: false,
      error: `The file has ${rows.length.toLocaleString()} rows; a batch can hold ${LIMITS.batchRows.toLocaleString()}. Split it into smaller files.`,
    };
  }
  return { ok: true, rows, problems, ignoredColumns, blankRows };
}
