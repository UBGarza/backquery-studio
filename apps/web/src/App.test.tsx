import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateQuery, getBatch, getSettings, listBatches, listItems, saveItem } from "./api";
import { App } from "./App";
import { makeGenerated } from "./test-factories";

vi.mock("./api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./api")>();
  return {
    ...actual,
    getSettings: vi.fn(),
    listItems: vi.fn(),
    generateQuery: vi.fn(),
    saveItem: vi.fn(),
    listBatches: vi.fn(),
    getBatch: vi.fn(),
  };
});

const saved = {
  id: 1,
  artist: "Radiohead",
  topic: "OK Computer",
  passage: "Released in 1997.",
  query: "When was OK Computer released?",
  createdAt: "2026-12-08T05:02:46.134Z",
  generation: null,
  batchName: null,
  passageId: null, sourceUrl: null,
};

/** Pretend the window is narrow (below the sidebar breakpoint). jsdom has no matchMedia of its own. */
function stubNarrowScreen() {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("max-width"),
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

/** A card's fields, in order: [label, value] pairs. */
function fieldsOf(card: HTMLElement) {
  const labels = within(card).getAllByRole("term").map((el) => el.textContent);
  const values = within(card).getAllByRole("definition").map((el) => el.textContent);
  return labels.map((label, i) => [label, values[i]]);
}

afterEach(() => {
  vi.unstubAllGlobals();
  // Each test starts on the form, without #examples in the address.
  window.history.replaceState(null, "", "/");
});

beforeEach(() => {
  localStorage.clear();
  vi.mocked(getSettings).mockResolvedValue({
    provider: "openai",
    model: "gpt-5.6-luna",
    hasApiKey: { openai: true, anthropic: false },
    database: "backquery_db",
  });
  vi.mocked(listItems).mockReset();
  vi.mocked(generateQuery).mockReset();
  vi.mocked(saveItem).mockReset();
});

describe("App", () => {
  it("explains what the page does", () => {
    vi.mocked(listItems).mockResolvedValue([]);
    render(<App />);
    expect(
      screen.getByText(
        "Generate a question for a given passage about a music artist. Include the general topic to help narrow down the passage content.",
      ),
    ).toBeInTheDocument();
  });

  it("links to the examples instead of showing one on the page", () => {
    vi.mocked(listItems).mockResolvedValue([]);
    render(<App />);
    expect(screen.getByRole("link", { name: "See examples" })).toHaveAttribute("href", "#examples");
    expect(screen.queryByText(/J Balvin/)).not.toBeInTheDocument();
  });

  it("shows the examples full page, each field on its own line, then goes back to the form as it was", async () => {
    const user = userEvent.setup();
    vi.mocked(listItems).mockResolvedValue([]);
    render(<App />);
    await user.type(screen.getByLabelText("Artist"), "Shakira");

    await user.click(screen.getByRole("link", { name: "See examples" }));
    const page = screen.getByRole("region", { name: "Examples" });
    expect(screen.getByRole("heading", { name: "Examples" })).toHaveFocus();
    expect(screen.queryByLabelText("Artist")).not.toBeVisible();

    const spanish = within(page).getByRole("article", { name: "A passage in Spanish" });
    expect(fieldsOf(spanish)).toEqual([
      ["Artist", "J Balvin"],
      ["Topic", "Gira"],
      [
        "Passage",
        "La gira norteamericana «Back to the Rayo 2025» de J Balvin recorrerá 27 ciudades de Estados Unidos y Canadá. Comenzará el 20 de marzo en el State Farm Arena de Atlanta e incluirá una presentación el 16 de mayo en el Climate Pledge Arena de Seattle.",
      ],
    ]);
    const english = within(page).getByRole("article", { name: "A passage in English" });
    expect(fieldsOf(english)).toEqual([
      ["Artist", "Bruce Springsteen"],
      ["Topic", "Tour 2026"],
      [
        "Passage",
        "The Land of Hope and Dreams American Tour was a 20-show North American tour featuring Bruce Springsteen, the E Street Band, and guest musician Tom Morello. It began on March 31, 2026, in Minneapolis, Minnesota.",
      ],
    ]);

    // The examples are the app's own text: no source credits, no links.
    expect(page).not.toHaveTextContent(/Wikipedia|CC BY-SA/);
    expect(within(spanish).queryAllByRole("link")).toEqual([]);
    expect(within(english).queryAllByRole("link")).toEqual([]);

    await user.click(screen.getByRole("button", { name: "← Back to the form" }));
    expect(screen.queryByRole("region", { name: "Examples" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Artist")).toBeVisible();
    expect(screen.getByLabelText("Artist")).toHaveValue("Shakira");
    expect(screen.getByRole("link", { name: "See examples" })).toHaveFocus();
  });

  it("the browser's Back button also returns to the form", async () => {
    const user = userEvent.setup();
    vi.mocked(listItems).mockResolvedValue([]);
    render(<App />);
    await user.click(screen.getByRole("link", { name: "See examples" }));
    expect(screen.getByRole("region", { name: "Examples" })).toBeInTheDocument();

    await act(async () => {
      window.location.hash = "";
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(screen.queryByRole("region", { name: "Examples" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Artist")).toBeVisible();
  });

  it("opens straight on the examples from a link to #examples", () => {
    window.location.hash = "#examples";
    vi.mocked(listItems).mockResolvedValue([]);
    render(<App />);
    expect(screen.getByRole("region", { name: "Examples" })).toBeInTheDocument();
  });

  it("offers the examples in Batch mode too", async () => {
    localStorage.setItem("backquery.mode", "batch");
    vi.mocked(listItems).mockResolvedValue([]);
    vi.mocked(listBatches).mockResolvedValue([]);
    render(<App />);
    expect(screen.getByRole("link", { name: "See examples" })).toBeInTheDocument();
    expect(await screen.findByText(/No batches yet/)).toBeInTheDocument();
  });

  it("loads the saved collection when the page opens", async () => {
    vi.mocked(listItems).mockResolvedValue([saved]);
    render(<App />);
    expect(await screen.findByText("When was OK Computer released?")).toBeInTheDocument();
  });

  it("adds a newly saved record to the top of the collection without reloading", async () => {
    const user = userEvent.setup();
    vi.mocked(listItems).mockResolvedValue([saved]);
    vi.mocked(generateQuery).mockResolvedValue(makeGenerated("Who produced Homogenic?"));
    vi.mocked(saveItem).mockImplementation(async (req) => ({ ...req, id: 2, createdAt: "2026-12-08T06:00:00.000Z", batchName: null, passageId: null, sourceUrl: null }));
    render(<App />);
    await screen.findByText("When was OK Computer released?");

    await user.type(screen.getByLabelText("Artist"), "Björk");
    await user.type(screen.getByLabelText("Topic"), "Homogenic");
    await user.type(screen.getByLabelText("Passage"), "Produced with Mark Bell.");
    await user.click(screen.getByRole("button", { name: "Generate" }));
    await screen.findByLabelText("Generated query");
    await user.click(screen.getByRole("button", { name: "Save" }));

    const rows = await screen.findAllByRole("row");
    expect(rows[1]).toHaveTextContent("Who produced Homogenic?");
    expect(rows[2]).toHaveTextContent("When was OK Computer released?");
    expect(listItems).toHaveBeenCalledTimes(1);
  });

  it("shows an error if the collection can't be loaded", async () => {
    const { ApiError } = await import("./api");
    vi.mocked(listItems).mockRejectedValue(new ApiError(500, "Internal server error"));
    render(<App />);
    expect(await screen.findByText(/Could not load the saved collection: Internal server error/)).toBeInTheDocument();
  });
});

describe("App modes", () => {
  it("starts in Studio mode, with the form and the collection table", async () => {
    vi.mocked(listItems).mockResolvedValue([saved]);
    render(<App />);
    expect(await screen.findByRole("table")).toBeInTheDocument();
    expect(screen.getByLabelText("Passage")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Studio mode" })).toBeChecked();
  });

  it("Flashcard mode shows the saved records as cards instead, and is remembered", async () => {
    const user = userEvent.setup();
    vi.mocked(listItems).mockResolvedValue([saved]);
    render(<App />);
    await screen.findByRole("table");

    await user.click(screen.getByRole("radio", { name: "Flashcard mode" }));
    expect(screen.getByRole("region", { name: "Flashcards" })).toHaveTextContent("When was OK Computer released?");
    expect(screen.queryByLabelText("Passage")).not.toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByText(/For example,/)).not.toBeInTheDocument();
    expect(localStorage.getItem("backquery.mode")).toBe("flashcards");

    await user.click(screen.getByRole("radio", { name: "Studio mode" }));
    expect(screen.getByLabelText("Passage")).toBeInTheDocument();
  });

  it("Batch mode shows the batch list and upload instead of the form", async () => {
    const user = userEvent.setup();
    vi.mocked(listItems).mockResolvedValue([saved]);
    vi.mocked(listBatches).mockResolvedValue([]);
    render(<App />);
    await screen.findByRole("table");

    await user.click(screen.getByRole("radio", { name: "Batch mode" }));
    expect(screen.getByRole("region", { name: "Batches" })).toBeInTheDocument();
    expect(screen.getByLabelText("CSV file")).toBeInTheDocument();
    expect(await screen.findByText(/No batches yet/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Passage")).not.toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(localStorage.getItem("backquery.mode")).toBe("batch");
  });

  it("opens a batch to work through it, and goes back to the list", async () => {
    const user = userEvent.setup();
    localStorage.setItem("backquery.mode", "batch");
    vi.mocked(listItems).mockResolvedValue([]);
    const summary = { id: 4, name: "Lote 1", createdAt: "2026-12-14T09:00:00.000Z", total: 1, done: 0 };
    vi.mocked(listBatches).mockResolvedValue([summary]);
    vi.mocked(getBatch).mockResolvedValue({
      ...summary,
      rows: [{ position: 1, passageId: null, sourceUrl: null, artist: "Rosalía", topic: "Motomami", passage: "Motomami, 2022.", item: null }],
    });
    render(<App />);

    await user.click(await screen.findByRole("button", { name: "Open Lote 1" }));
    expect(await screen.findByLabelText("Artist")).toHaveValue("Rosalía");
    expect(screen.getByText("Row 1 of 1")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "← All batches" }));
    expect(await screen.findByRole("button", { name: "Open Lote 1" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Artist")).not.toBeInTheDocument();
  });

  it("opens in the mode chosen last time", async () => {
    localStorage.setItem("backquery.mode", "flashcards");
    vi.mocked(listItems).mockResolvedValue([saved]);
    render(<App />);
    expect(await screen.findByText("1 of 1")).toBeInTheDocument();
    expect(screen.queryByLabelText("Passage")).not.toBeInTheDocument();
  });
});

describe("App settings button and themes", () => {
  it("has a Settings button that hides and shows the settings sidebar", async () => {
    const user = userEvent.setup();
    vi.mocked(listItems).mockResolvedValue([]);
    render(<App />);
    const gear = screen.getByRole("button", { name: "Settings" });

    expect(gear).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("complementary")).toBeInTheDocument();

    await user.click(gear);
    expect(gear).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();

    await user.click(gear);
    expect(screen.getByRole("complementary")).toBeInTheDocument();
  });

  it("on a narrow screen, starts closed, opens over the page, and closes with Escape", async () => {
    stubNarrowScreen();
    const user = userEvent.setup();
    vi.mocked(listItems).mockResolvedValue([]);
    render(<App />);
    const gear = screen.getByRole("button", { name: "Settings" });
    expect(gear).toHaveAttribute("aria-expanded", "false");

    await user.click(gear);
    expect(screen.getByRole("complementary")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Close settings" })).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
    expect(gear).toHaveFocus();
  });

  it("doesn't save the automatic theme, so it keeps following the operating system", async () => {
    vi.mocked(listItems).mockResolvedValue([]);
    render(<App />);
    await screen.findByRole("radio", { name: "Wyse terminal" });
    expect(localStorage.getItem("backquery.theme")).toBeNull();
  });

  it("applies a chosen theme to the page and remembers it", async () => {
    const user = userEvent.setup();
    vi.mocked(listItems).mockResolvedValue([]);
    render(<App />);

    await user.click(screen.getByRole("radio", { name: "Wyse terminal" }));
    expect(document.documentElement.dataset.theme).toBe("wyse");
    expect(localStorage.getItem("backquery.theme")).toBe("wyse");
  });
});
