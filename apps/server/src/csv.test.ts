import { describe, expect, it } from "vitest";
import { toCsv } from "./csv";

describe("toCsv", () => {
  it("writes a header row and one line per row, with CRLF line endings", () => {
    expect(toCsv([{ a: 1, b: 2 }], ["a", "b"])).toBe("a,b\r\n1,2\r\n");
  });

  it("quotes a field containing commas, quotes, or newlines, doubling embedded quotes", () => {
    const rows = [{ text: 'He said "hi", then left\nagain' }];
    expect(toCsv(rows, ["text"])).toBe('text\r\n"He said ""hi"", then left\nagain"\r\n');
  });

  it("quotes a field containing a carriage return", () => {
    expect(toCsv([{ t: "a\rb" }], ["t"])).toBe('t\r\n"a\rb"\r\n');
  });

  it("passes non-ASCII text through unchanged", () => {
    expect(toCsv([{ artist: "Björk" }], ["artist"])).toBe("artist\r\nBjörk\r\n");
  });

  it("writes only the header when there are no rows", () => {
    expect(toCsv([], ["a"])).toBe("a\r\n");
  });

  it("writes null and undefined as empty fields", () => {
    expect(toCsv([{ a: null, b: undefined, c: "x" }], ["a", "b", "c"])).toBe("a,b,c\r\n,,x\r\n");
  });

  it("only writes the requested columns, in the requested order", () => {
    expect(toCsv([{ a: 1, b: 2, c: 3 }], ["c", "a"])).toBe("c,a\r\n3,1\r\n");
  });

  it("rejects column names that aren't keys of the row type (checked by tsc)", () => {
    // @ts-expect-error "nope" is not a key of { a: number }
    toCsv([{ a: 1 }], ["nope"]);
  });
});
