import { describe, expect, it } from "vitest";
import { makeQaInput } from "../../test/factories";
import { LlmError } from "./errors";
import { artistForModel, buildMessages, cleanQuery } from "./prompt";

const input = makeQaInput();

describe("buildMessages", () => {
  it("returns a system message and a user message", () => {
    const messages = buildMessages(input);
    expect(messages.map((m) => m.role)).toEqual(["system", "user"]);
  });

  it("asks for exactly one fact and forbids combining questions", () => {
    const system = buildMessages(input)[0]?.content ?? "";
    expect(system).toMatch(/exactly one fact/i);
    expect(system).toMatch(/never combine two questions/i);
  });

  it("asks for the question in the same language as the passage", () => {
    const system = buildMessages(input)[0]?.content ?? "";
    expect(system).toMatch(/same language as the passage/i);
  });

  it("includes the artist, topic, and passage verbatim in the user message", () => {
    const user = buildMessages(input)[1];
    expect(user?.content).toContain(input.artist);
    expect(user?.content).toContain(input.topic);
    expect(user?.content).toContain(input.passage);
  });

  it("sends the artist without a trailing parenthetical such as (cantante)", () => {
    const user = buildMessages({ ...input, artist: "J Balvin (cantante)" })[1]?.content ?? "";
    expect(user.split("\n")[0]).toBe("Artist: J Balvin");
  });
});

describe("artistForModel", () => {
  it.each([
    ["J Balvin (cantante)", "J Balvin"],
    ["Prince (musician)", "Prince"],
    ["Genesis (band) (UK)", "Genesis"],
    ["Björk  (cantante)  ", "Björk"],
    // Brackets that aren't at the end are part of the name.
    ["(hed) p.e.", "(hed) p.e."],
    ["Sunn O)))", "Sunn O)))"],
    ["Rosalía", "Rosalía"],
    // Nothing would be left: keep the name as entered.
    ["(cantante)", "(cantante)"],
  ])("%s → %s", (artist, expected) => {
    expect(artistForModel(artist)).toBe(expected);
  });
});

describe("cleanQuery", () => {
  it("strips surrounding straight quotes", () => {
    expect(cleanQuery('"Who produced Homogenic?"')).toBe("Who produced Homogenic?");
  });

  it("strips a Question: label and keeps only the first line", () => {
    expect(cleanQuery("Question: Who produced it?\n\nExtra text")).toBe("Who produced it?");
  });

  it("strips a Q: label case-insensitively", () => {
    expect(cleanQuery("q: When was it released?")).toBe("When was it released?");
  });

  it("strips surrounding curly quotes", () => {
    expect(cleanQuery("“Curly?”")).toBe("Curly?");
  });

  it("skips leading blank lines", () => {
    expect(cleanQuery("\n\n  Who mixed it?  \n")).toBe("Who mixed it?");
  });

  it("handles a label on its own line, followed by the question", () => {
    expect(cleanQuery("Question:\nWho produced it?")).toBe("Who produced it?");
  });

  it("strips surrounding single quotes, straight or curly", () => {
    expect(cleanQuery("'Who produced it?'")).toBe("Who produced it?");
    expect(cleanQuery("‘Who produced it?’")).toBe("Who produced it?");
  });

  it("keeps apostrophes that are part of the question", () => {
    expect(cleanQuery("Which of Björk's albums came out in 1997?")).toBe("Which of Björk's albums came out in 1997?");
    expect(cleanQuery("'Joga' is on which album?")).toBe("'Joga' is on which album?");
  });

  it("throws LlmError when nothing is left", () => {
    expect(() => cleanQuery("   \n  ")).toThrow(LlmError);
  });
});
