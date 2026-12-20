import { describe, expect, it } from "vitest";
import { toJsonl } from "./jsonl";

describe("toJsonl", () => {
  it("writes one object per line, keys in column order, missing values as null", () => {
    const rows = [{ b: 2, a: "x" }, { b: null, a: "y" }];
    expect(toJsonl(rows, ["a", "b"])).toBe('{"a":"x","b":2}\n{"a":"y","b":null}\n');
  });

  it("keeps a value with line breaks, quotes and accents on one line", () => {
    const text = toJsonl([{ passage: 'Björk said "hi",\r\nthen left' }], ["passage"]);
    expect(text.split("\n")).toHaveLength(2); // the line, and the empty string after its newline
    expect(JSON.parse(text)).toEqual({ passage: 'Björk said "hi",\r\nthen left' });
  });

  it("is empty for no rows", () => {
    expect(toJsonl([], [])).toBe("");
  });
});
