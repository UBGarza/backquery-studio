/** A field needs quotes if it contains a comma, a double quote, or a line break (RFC 4180). */
const NEEDS_QUOTES = /[",\r\n]/;

function field(value: unknown): string {
  if (value === null || value === undefined) return "";
  const text = String(value);
  return NEEDS_QUOTES.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/**
 * Build an RFC 4180 CSV: a header row, then one line per row, each ending in CRLF.
 *
 * Generic over the row type T, and `columns` may only name keys that T really has:
 * `toCsv(items, ["artist", "nope"])` is a compile error, not an empty column.
 */
export function toCsv<T extends Record<string, unknown>>(
  rows: readonly T[],
  columns: readonly (keyof T & string)[],
): string {
  const lines = [columns.map(field).join(",")];
  for (const row of rows) {
    lines.push(columns.map((column) => field(row[column])).join(","));
  }
  return lines.map((line) => `${line}\r\n`).join("");
}
