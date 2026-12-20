import { QaInputSchema, QaItemSchema } from "@backquery/shared";
import { describe, expect, it } from "vitest";
import { makeQaInput, makeQaItem } from "./factories";

describe("test factories", () => {
  it("makeQaInput returns valid input by default", () => {
    expect(QaInputSchema.safeParse(makeQaInput()).success).toBe(true);
  });

  it("makeQaInput applies overrides and keeps the other defaults", () => {
    const input = makeQaInput({ passage: "Only this changes." });
    expect(input.passage).toBe("Only this changes.");
    expect(input.artist).toBe(makeQaInput().artist);
  });

  it("makeQaItem returns a valid saved item by default", () => {
    expect(QaItemSchema.safeParse(makeQaItem()).success).toBe(true);
  });

  it("makeQaItem applies overrides", () => {
    expect(makeQaItem({ id: 42, query: "Why?" })).toMatchObject({ id: 42, query: "Why?" });
  });
});
