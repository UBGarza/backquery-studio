import type { QaItem } from "@backquery/shared";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Collection } from "./Collection";

const item = (overrides: Partial<QaItem> = {}): QaItem => ({
  id: 1,
  artist: "Radiohead",
  topic: "OK Computer",
  passage: "OK Computer is the third studio album by Radiohead.",
  query: "When was OK Computer released?",
  createdAt: "2026-12-08T05:02:46.134Z",
  generation: null,
  batchName: null,
  passageId: null, sourceUrl: null,
  ...overrides,
});

describe("Collection", () => {
  it("shows a friendly message when nothing is saved yet", () => {
    render(<Collection items={[]} />);
    expect(screen.getByText("Nothing saved yet.")).toBeInTheDocument();
  });

  it("shows one table row per saved record, in the order given", () => {
    render(<Collection items={[item({ id: 2, artist: "Björk" }), item({ id: 1 })]} />);
    const rows = screen.getAllByRole("row").slice(1); // skip the header row
    expect(rows).toHaveLength(2);
    expect(within(rows[0] as HTMLElement).getByText("Björk")).toBeInTheDocument();
    expect(within(rows[1] as HTMLElement).getByText("Radiohead")).toBeInTheDocument();
  });

  it("shortens long passages to 120 characters, keeping the full text on hover", () => {
    const long = "x".repeat(200);
    render(<Collection items={[item({ passage: long })]} />);
    const cell = screen.getByTitle(long);
    expect(cell.textContent).toBe(`${"x".repeat(120)}…`);
  });

  it("names the batch a record was saved from", () => {
    render(<Collection items={[item({ id: 2, batchName: "Lote 1" }), item({ id: 1 })]} />);
    const rows = screen.getAllByRole("row").slice(1);
    expect(within(rows[0] as HTMLElement).getByText("Batch: Lote 1")).toBeInTheDocument();
    expect(within(rows[1] as HTMLElement).queryByText(/Batch:/)).not.toBeInTheDocument();
  });

  it("links to the CSV download", () => {
    render(<Collection items={[item()]} />);
    expect(screen.getByRole("link", { name: /Export CSV/ })).toHaveAttribute("href", "/api/items.csv");
    expect(screen.getByRole("link", { name: /Export JSONL/ })).toHaveAttribute("href", "/api/items.jsonl");
  });

  it("shows how many records are saved", () => {
    render(<Collection items={[item({ id: 2 }), item({ id: 1 })]} />);
    expect(screen.getByRole("heading", { name: /Saved collection \(2\)/ })).toBeInTheDocument();
  });

  it("shows which model wrote each question, and marks the ones that were edited", () => {
    const generation: NonNullable<QaItem["generation"]> = {
      generatedQuery: "When was OK Computer released?",
      provider: "openai",
      model: "gpt-5.6-luna",
      durationMs: 950,
      inputTokens: 212,
      outputTokens: 15,
      reasoningTokens: 0,
    };
    render(
      <Collection
        items={[
          item({ id: 3, query: "Where was OK Computer recorded?", generation }),
          item({ id: 2, generation }),
          item({ id: 1 }),
        ]}
      />,
    );
    const rows = screen.getAllByRole("row").slice(1);
    expect(rows[0]).toHaveTextContent("gpt-5.6-luna · edited");
    expect(rows[1]).toHaveTextContent("gpt-5.6-luna");
    expect(rows[1]).not.toHaveTextContent("edited");
    expect(rows[2]).not.toHaveTextContent("gpt-5.6-luna");
  });
});
