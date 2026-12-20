import type { BatchSummary } from "@backquery/shared";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, createBatch, deleteBatch, listBatches } from "../api";
import { Batches } from "./Batches";

vi.mock("../api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api")>();
  return { ...actual, listBatches: vi.fn(), createBatch: vi.fn(), deleteBatch: vi.fn() };
});

const summary = (overrides: Partial<BatchSummary> = {}): BatchSummary => ({
  id: 1,
  name: "Lote 1",
  createdAt: "2026-12-14T10:00:00.000Z",
  total: 120,
  done: 37,
  ...overrides,
});

const csv = (text: string, name = "Canciones 2026.csv") => new File([text], name, { type: "text/csv" });
const GOOD = "artist,topic,passage\nRosalía,Motomami,Salió en 2022.\nBjörk,Homogenic,\"Homogenic, 1997.\"\n";

beforeEach(() => {
  vi.mocked(listBatches).mockReset().mockResolvedValue([]);
  vi.mocked(createBatch).mockReset();
  vi.mocked(deleteBatch).mockReset().mockResolvedValue(undefined);
});

function renderBatches() {
  const onChanged = vi.fn();
  const onOpen = vi.fn();
  render(<Batches onChanged={onChanged} onOpen={onOpen} />);
  return { onChanged, onOpen, user: userEvent.setup() };
}

describe("Batches: the list", () => {
  it("invites an upload when there are no batches", async () => {
    renderBatches();
    expect(await screen.findByText(/No batches yet/)).toBeInTheDocument();
  });

  it("explains the file format: the columns, the optional IDs, and UTF-8", async () => {
    renderBatches();
    expect(await screen.findByText(/^The first row must name the columns/)).toHaveTextContent(
      "The first row must name the columns artist, topic and passage. Optional passage_id and source_url columns are kept with each row and included in the export, but can't be edited in the app. Other columns are ignored. Save the file as UTF-8 so international characters such as ñ and é keep their correct encoding: if you're using Excel to export the CSV, choose “CSV UTF-8 (Comma delimited)”.",
    );
  });

  it("shows each batch with its progress", async () => {
    vi.mocked(listBatches).mockResolvedValue([summary(), summary({ id: 2, name: "Lote 2", total: 5, done: 5 })]);
    renderBatches();
    const items = await screen.findAllByRole("listitem");
    expect(within(items[0] as HTMLElement).getByText("Lote 1")).toBeInTheDocument();
    expect(within(items[0] as HTMLElement).getByText(/37 of 120 done/)).toBeInTheDocument();
    expect(within(items[1] as HTMLElement).getByText(/5 of 5 done/)).toBeInTheDocument();
  });

  it("says so when the list can't load", async () => {
    vi.mocked(listBatches).mockRejectedValue(new ApiError(500, "Internal server error"));
    renderBatches();
    expect(await screen.findByRole("alert")).toHaveTextContent(/Could not load batches: Internal server error/);
  });

  it("asks before deleting, then removes the batch", async () => {
    vi.mocked(listBatches).mockResolvedValue([summary()]);
    const { user, onChanged } = renderBatches();
    await user.click(await screen.findByRole("button", { name: "Delete Lote 1" }));
    expect(screen.getByText("Delete “Lote 1”? Records already saved from it stay in your collection, without the batch name.")).toBeInTheDocument();
    expect(deleteBatch).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Delete batch" }));
    expect(deleteBatch).toHaveBeenCalledWith(1);
    expect(await screen.findByText(/No batches yet/)).toBeInTheDocument();
    expect(onChanged).toHaveBeenCalled();
  });

  it("opens a batch", async () => {
    vi.mocked(listBatches).mockResolvedValue([summary({ id: 6 })]);
    const { user, onOpen } = renderBatches();
    await user.click(await screen.findByRole("button", { name: "Open Lote 1" }));
    expect(onOpen).toHaveBeenCalledWith(6);
  });

  it("links each batch to its CSV download", async () => {
    vi.mocked(listBatches).mockResolvedValue([summary({ id: 6 })]);
    renderBatches();
    expect(await screen.findByRole("link", { name: "Export Lote 1 as CSV" })).toHaveAttribute(
      "href",
      "/api/batches/6/export.csv",
    );
    expect(screen.getByRole("link", { name: "Export Lote 1 as JSONL" })).toHaveAttribute("href", "/api/batches/6/export.jsonl");
  });

  it("can cancel a delete", async () => {
    vi.mocked(listBatches).mockResolvedValue([summary()]);
    const { user } = renderBatches();
    await user.click(await screen.findByRole("button", { name: "Delete Lote 1" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(deleteBatch).not.toHaveBeenCalled();
    expect(screen.getByText("Lote 1")).toBeInTheDocument();
  });
});

describe("Batches: uploading", () => {
  it("previews the file, names the batch after it, and creates it", async () => {
    vi.mocked(createBatch).mockResolvedValue(summary({ id: 9, name: "Canciones 2026", total: 2, done: 0 }));
    const { user, onChanged } = renderBatches();
    await user.upload(screen.getByLabelText("CSV file"), csv(GOOD));

    expect(await screen.findByText("2 rows ready.")).toBeInTheDocument();
    expect(screen.getByLabelText("Batch name")).toHaveValue("Canciones 2026");
    expect(screen.getByRole("table")).toHaveTextContent("Rosalía");

    await user.click(screen.getByRole("button", { name: "Create batch" }));
    expect(createBatch).toHaveBeenCalledWith({
      name: "Canciones 2026",
      rows: [
        { artist: "Rosalía", topic: "Motomami", passage: "Salió en 2022.", passageId: null, sourceUrl: null },
        { artist: "Björk", topic: "Homogenic", passage: "Homogenic, 1997.", passageId: null, sourceUrl: null },
      ],
    });
    expect(await screen.findByRole("status")).toHaveTextContent("Created batch “Canciones 2026” with 2 rows.");
    expect(within(screen.getByRole("list")).getByText("Canciones 2026")).toBeInTheDocument();
    expect(screen.queryByLabelText("Batch name")).not.toBeInTheDocument();
    expect(onChanged).toHaveBeenCalled();

    // Choosing the next file clears the note about the last one.
    await user.upload(screen.getByLabelText("CSV file"), csv(GOOD));
    expect(await screen.findByLabelText("Batch name")).toBeInTheDocument();
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("lists the rows to fix and won't create the batch until they're fixed", async () => {
    const { user } = renderBatches();
    await user.upload(screen.getByLabelText("CSV file"), csv("artist,topic,passage\nA,,P\n"));
    expect(await screen.findByText("Row 2: topic is empty.")).toBeInTheDocument();
    expect(screen.getByText("1 row found.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create batch" })).toBeDisabled();
  });

  it("explains how to re-save a file that isn't UTF-8", async () => {
    const { user } = renderBatches();
    const windows1252 = new File([new Uint8Array([0x61, 0xf1, 0x6f])], "lote.csv", { type: "text/csv" });
    await user.upload(screen.getByLabelText("CSV file"), windows1252);
    expect(await screen.findByRole("alert")).toHaveTextContent(/CSV UTF-8/);
  });

  it("shows the server's message, such as a name that's taken, and keeps the preview", async () => {
    vi.mocked(createBatch).mockRejectedValue(new ApiError(409, 'A batch named "Lote 1" already exists. Choose another name.'));
    const { user } = renderBatches();
    await user.upload(screen.getByLabelText("CSV file"), csv(GOOD));
    await user.click(await screen.findByRole("button", { name: "Create batch" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/already exists/);
    expect(screen.getByLabelText("Batch name")).toBeInTheDocument();
  });

  it("needs a name", async () => {
    const { user } = renderBatches();
    await user.upload(screen.getByLabelText("CSV file"), csv(GOOD));
    await user.clear(await screen.findByLabelText("Batch name"));
    expect(screen.getByRole("button", { name: "Create batch" })).toBeDisabled();
  });

  it("Cancel drops the chosen file", async () => {
    const { user } = renderBatches();
    await user.upload(screen.getByLabelText("CSV file"), csv(GOOD));
    await user.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(screen.queryByLabelText("Batch name")).not.toBeInTheDocument();
  });
});
