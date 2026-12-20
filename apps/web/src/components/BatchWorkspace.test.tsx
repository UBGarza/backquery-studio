import type { BatchDetail, QaItem } from "@backquery/shared";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, generateQuery, getBatch, saveBatchRow } from "../api";
import { makeGenerated } from "../test-factories";
import { BatchWorkspace } from "./BatchWorkspace";

vi.mock("../api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api")>();
  return { ...actual, getBatch: vi.fn(), saveBatchRow: vi.fn(), generateQuery: vi.fn() };
});

const savedItem = (id: number, overrides: Partial<QaItem> = {}): QaItem => ({
  id,
  artist: "Björk",
  topic: "Homogenic",
  passage: "Homogenic, 1997.",
  query: "¿Cuándo salió Homogenic?",
  createdAt: "2026-12-14T10:00:00.000Z",
  generation: null,
  batchName: "Lote 1",
  passageId: null, sourceUrl: null,
  ...overrides,
});

function makeBatch(): BatchDetail {
  return {
    id: 4,
    name: "Lote 1",
    createdAt: "2026-12-14T09:00:00.000Z",
    total: 3,
    done: 1,
    rows: [
      { position: 1, passageId: null, sourceUrl: null, artist: "Björk", topic: "Homogenic", passage: "Homogenic, 1997.", item: savedItem(50) },
      { position: 2, passageId: null, sourceUrl: null, artist: "Rosalía", topic: "Motomami", passage: "Motomami, 2022.", item: null },
      { position: 3, passageId: null, sourceUrl: null, artist: "Shakira", topic: "Pies descalzos", passage: "Pies descalzos, 1995.", item: null },
    ],
  };
}

beforeEach(() => {
  localStorage.clear();
  vi.mocked(getBatch).mockReset().mockResolvedValue(makeBatch());
  vi.mocked(generateQuery).mockReset().mockResolvedValue(makeGenerated("¿Cuándo salió Motomami?"));
  vi.mocked(saveBatchRow)
    .mockReset()
    .mockImplementation(async (_id, position, req) => ({ ...savedItem(60 + position), ...req }));
});

function renderWorkspace() {
  const onSaved = vi.fn();
  const onBack = vi.fn();
  render(<BatchWorkspace batchId={4} onBack={onBack} onSaved={onSaved} />);
  return { onSaved, onBack, user: userEvent.setup() };
}

describe("BatchWorkspace", () => {
  it("opens on the first unfinished row, with its fields filled in", async () => {
    renderWorkspace();
    expect(await screen.findByRole("heading", { name: "Lote 1" })).toBeInTheDocument();
    expect(screen.getByText("Row 2 of 3")).toBeInTheDocument();
    expect(screen.getByText("1 of 3 done.")).toBeInTheDocument();
    expect(screen.getByText("Not saved yet.")).toBeInTheDocument();
    expect(screen.getByLabelText("Artist")).toHaveValue("Rosalía");
    expect(screen.getByLabelText("Passage")).toHaveValue("Motomami, 2022.");
    expect(getBatch).toHaveBeenCalledWith(4);
  });

  it("moves between rows with the arrows, wrapping around", async () => {
    const { user } = renderWorkspace();
    await screen.findByText("Row 2 of 3");
    await user.click(screen.getByRole("button", { name: "Next row" }));
    expect(screen.getByLabelText("Artist")).toHaveValue("Shakira");
    await user.click(screen.getByRole("button", { name: "Next row" }));
    expect(screen.getByText("Row 1 of 3")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Previous row" }));
    expect(screen.getByText("Row 3 of 3")).toBeInTheDocument();
  });

  it("shows a saved row's record and question", async () => {
    const { user } = renderWorkspace();
    await screen.findByText("Row 2 of 3");
    await user.click(screen.getByRole("button", { name: "Previous row" }));
    expect(screen.getByText("Saved as record #50. Saving again updates it.")).toBeInTheDocument();
    expect(screen.getByLabelText("Generated query")).toHaveValue("¿Cuándo salió Homogenic?");
  });

  it("does not keep a half-typed change when moving to another row and back", async () => {
    const { user } = renderWorkspace();
    await screen.findByText("Row 2 of 3");
    await user.type(screen.getByLabelText("Topic"), " (álbum)");
    await user.click(screen.getByRole("button", { name: "Next row" }));
    await user.click(screen.getByRole("button", { name: "Previous row" }));
    expect(screen.getByLabelText("Topic")).toHaveValue("Motomami");
  });

  it("saves the row, marks it done, and goes on to the next unfinished row", async () => {
    const { user, onSaved } = renderWorkspace();
    await screen.findByText("Row 2 of 3");
    await user.click(screen.getByRole("button", { name: "Generate" }));
    await user.click(await screen.findByRole("button", { name: "Save" }));

    expect(saveBatchRow).toHaveBeenCalledWith(4, 2, expect.objectContaining({ query: "¿Cuándo salió Motomami?" }));
    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ id: 62 }));
    expect(await screen.findByText("Saved row 2 as record #62. Now on row 3.")).toHaveAttribute("role", "status");
    expect(screen.getByText("Row 3 of 3")).toBeInTheDocument();
    expect(screen.getByText("2 of 3 done.")).toBeInTheDocument();
    expect(screen.getByLabelText("Artist")).toHaveValue("Shakira");
  });

  it("says when every row is done", async () => {
    const { user } = renderWorkspace();
    await screen.findByText("Row 2 of 3");
    for (const _ of [2, 3]) {
      await user.click(screen.getByRole("button", { name: "Generate" }));
      await user.click(await screen.findByRole("button", { name: "Save" }));
    }
    expect(await screen.findByText("Saved row 3 as record #63. Every row in this batch is done.")).toHaveAttribute("role", "status");
    expect(screen.getByText("3 of 3 done.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next unfinished" })).toBeDisabled();
  });

  it("can stay on the row after saving, and remembers that choice", async () => {
    const { user } = renderWorkspace();
    await screen.findByText("Row 2 of 3");
    await user.click(screen.getByRole("checkbox", { name: /go to the next unfinished row/ }));
    await user.click(screen.getByRole("button", { name: "Generate" }));
    await user.click(await screen.findByRole("button", { name: "Save" }));

    expect(await screen.findByText("Saved as record #62. Saving again updates it.")).toBeInTheDocument();
    expect(screen.getByText("Row 2 of 3")).toBeInTheDocument();
    expect(localStorage.getItem("backquery.batch.advance")).toBe("off");
  });

  it("Next unfinished skips rows that are done", async () => {
    const { user } = renderWorkspace();
    await screen.findByText("Row 2 of 3");
    await user.click(screen.getByRole("button", { name: "Next row" }));
    await user.click(screen.getByRole("button", { name: "Next unfinished" }));
    expect(screen.getByText("Row 2 of 3")).toBeInTheDocument();
  });

  it("links to the batch's CSV download", async () => {
    renderWorkspace();
    expect(await screen.findByRole("link", { name: "Export CSV" })).toHaveAttribute("href", "/api/batches/4/export.csv");
    expect(screen.getByRole("link", { name: "Export JSONL" })).toHaveAttribute("href", "/api/batches/4/export.jsonl");
  });

  it("goes back to the batch list", async () => {
    const { user, onBack } = renderWorkspace();
    await user.click(await screen.findByRole("button", { name: "← All batches" }));
    expect(onBack).toHaveBeenCalled();
  });

  it("says so when the batch can't load, and still offers the way back", async () => {
    vi.mocked(getBatch).mockRejectedValue(new ApiError(404, "Batch not found"));
    renderWorkspace();
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not open the batch: Batch not found");
    expect(screen.getByRole("button", { name: "← All batches" })).toBeInTheDocument();
  });
});
