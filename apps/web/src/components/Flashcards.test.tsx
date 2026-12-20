import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { QaItem } from "@backquery/shared";
import { Flashcards } from "./Flashcards";

function item(id: number, overrides: Partial<QaItem> = {}): QaItem {
  return {
    id,
    artist: `Artist ${id}`,
    topic: `Topic ${id}`,
    passage: `Passage ${id}.`,
    query: `Query ${id}?`,
    createdAt: "2026-12-08T05:02:46.134Z",
    generation: null,
    batchName: null,
    passageId: null, sourceUrl: null,
    ...overrides,
  };
}

const generation: NonNullable<QaItem["generation"]> = {
  generatedQuery: "Query 1?",
  provider: "openai",
  model: "gpt-5.6-luna",
  durationMs: 1234,
  inputTokens: 212,
  outputTokens: 15,
  reasoningTokens: 64,
};

const three = [item(1), item(2), item(3)];

/** The card's fields, in the order they're shown: [label, value] pairs. */
function fields() {
  const card = within(screen.getByTestId("card-fields"));
  const labels = card.getAllByRole("term").map((el) => el.textContent);
  const values = card.getAllByRole("definition").map((el) => el.textContent);
  return labels.map((label, i) => [label, values[i]]);
}

afterEach(() => {
  vi.useRealTimers();
});

describe("Flashcards", () => {
  it("says there is nothing to show when the collection is empty", () => {
    render(<Flashcards items={[]} />);
    expect(screen.getByText(/Nothing saved yet/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Next card" })).not.toBeInTheDocument();
  });

  it("names the batch a record was saved from, and nothing for one saved in Studio mode", async () => {
    render(<Flashcards items={[item(1, { batchName: "Lote 1" }), item(2)]} />);
    expect(screen.getByText("Saved from batch “Lote 1”")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Next card" }));
    expect(screen.queryByText(/Saved from batch/)).not.toBeInTheDocument();
  });

  it("shows the artist, topic, query and passage, in that order, read-only", () => {
    render(<Flashcards items={three} />);
    expect(fields()).toEqual([
      ["Artist", "Artist 1"],
      ["Topic", "Topic 1"],
      ["Query", "Query 1?"],
      ["Passage", "Passage 1."],
    ]);
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.getByText("1 of 3")).toBeInTheDocument();
  });

  it("moves forward and backward, and wraps around at either end", async () => {
    const user = userEvent.setup();
    render(<Flashcards items={three} />);
    await user.click(screen.getByRole("button", { name: "Next card" }));
    expect(screen.getByText("2 of 3")).toBeInTheDocument();
    expect(fields()[0]).toEqual(["Artist", "Artist 2"]);

    await user.click(screen.getByRole("button", { name: "Next card" }));
    await user.click(screen.getByRole("button", { name: "Next card" }));
    expect(screen.getByText("1 of 3")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Previous card" }));
    expect(screen.getByText("3 of 3")).toBeInTheDocument();
    expect(fields()[2]).toEqual(["Query", "Query 3?"]);
  });

  it("also moves with the left and right arrow keys", async () => {
    const user = userEvent.setup();
    render(<Flashcards items={three} />);
    await user.keyboard("{ArrowRight}");
    expect(screen.getByText("2 of 3")).toBeInTheDocument();
    await user.keyboard("{ArrowLeft}{ArrowLeft}");
    expect(screen.getByText("3 of 3")).toBeInTheDocument();
  });

  it("leaves the arrow keys alone while typing in a field elsewhere on the page", async () => {
    const user = userEvent.setup();
    render(
      <>
        <input aria-label="Elsewhere" />
        <Flashcards items={three} />
      </>,
    );
    await user.click(screen.getByLabelText("Elsewhere"));
    await user.keyboard("{ArrowRight}");
    expect(screen.getByText("1 of 3")).toBeInTheDocument();
  });

  it("disables the arrows when there is only one record", () => {
    render(<Flashcards items={[item(1)]} />);
    expect(screen.getByRole("button", { name: "Next card" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Previous card" })).toBeDisabled();
  });

  it("keeps showing a valid card when the collection shrinks", () => {
    const { rerender } = render(<Flashcards items={three} />);
    rerender(<Flashcards items={[item(1)]} />);
    expect(screen.getByText("1 of 1")).toBeInTheDocument();
  });

  describe("model info", () => {
    it("shows what was saved about the model at the bottom of the card", () => {
      render(<Flashcards items={[item(1, { generation })]} />);
      const info = within(screen.getByRole("region", { name: "Model info" }));
      expect(info.getByText("OpenAI")).toBeInTheDocument();
      expect(info.getByText("gpt-5.6-luna")).toBeInTheDocument();
      expect(info.getByText("1.2 s")).toBeInTheDocument();
      expect(info.getByText("212 in / 15 out · 64 reasoning")).toBeInTheDocument();
      expect(info.getByText("No")).toBeInTheDocument();
    });

    it("shows the model's original wording when the query was edited", () => {
      render(<Flashcards items={[item(1, { query: "Edited?", generation })]} />);
      const info = within(screen.getByRole("region", { name: "Model info" }));
      expect(info.getByText("Yes. The model wrote: “Query 1?”")).toBeInTheDocument();
    });

    it("leaves out values that weren't recorded", () => {
      const sparse = { ...generation, provider: null, inputTokens: null, outputTokens: null, reasoningTokens: null };
      render(<Flashcards items={[item(1, { generation: sparse })]} />);
      const info = within(screen.getByRole("region", { name: "Model info" }));
      expect(info.queryByText("Provider")).not.toBeInTheDocument();
      expect(info.queryByText("Tokens")).not.toBeInTheDocument();
      expect(info.getByText("gpt-5.6-luna")).toBeInTheDocument();
    });

    it("says so when no model info was saved", () => {
      render(<Flashcards items={[item(1)]} />);
      expect(screen.getByRole("region", { name: "Model info" })).toHaveTextContent(
        "No model info was saved with this record.",
      );
    });
  });

  describe("copy", () => {
    it("copies the shown query to the clipboard", async () => {
      const user = userEvent.setup(); // installs a stand-in clipboard
      render(<Flashcards items={three} />);
      await user.click(screen.getByRole("button", { name: "Next card" }));
      await user.click(screen.getByRole("button", { name: "Copy query" }));
      expect(await navigator.clipboard.readText()).toBe("Query 2?");
      expect(screen.getByRole("button", { name: "Copied" })).toBeInTheDocument();
      expect(screen.getByRole("status")).toHaveTextContent("Copied to clipboard");
    });

    it("goes back to the copy icon after two seconds, or on moving to another card", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      render(<Flashcards items={three} />);
      await user.click(screen.getByRole("button", { name: "Copy query" }));
      await act(() => vi.advanceTimersByTimeAsync(2000));
      expect(screen.getByRole("button", { name: "Copy query" })).toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: "Copy query" }));
      await user.click(screen.getByRole("button", { name: "Next card" }));
      expect(screen.getByRole("button", { name: "Copy query" })).toBeInTheDocument();
    });

    it("explains what to do when the browser blocks the clipboard", async () => {
      const user = userEvent.setup();
      vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("denied"));
      render(<Flashcards items={three} />);
      await user.click(screen.getByRole("button", { name: "Copy query" }));
      expect(screen.getByRole("alert")).toHaveTextContent(/blocked clipboard access/);
    });
  });
});
