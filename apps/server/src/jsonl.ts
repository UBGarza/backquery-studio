/**
 * Build JSON Lines (https://jsonlines.org): one JSON object per line, each line ending in "\n".
 * Each object has exactly the keys in `columns`, in that order, with a missing value written as null.
 * JSON.stringify escapes line breaks inside values, so a passage with newlines stays on one line.
 *
 * Like toCsv, `columns` may only name keys that T really has.
 */
export function toJsonl<T extends Record<string, unknown>>(
  rows: readonly T[],
  columns: readonly (keyof T & string)[],
): string {
  return rows.map((row) => `${JSON.stringify(Object.fromEntries(columns.map((c) => [c, row[c] ?? null])))}\n`).join("");
}
