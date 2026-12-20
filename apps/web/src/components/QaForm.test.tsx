import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, generateQuery, saveItem } from "../api";
import { makeGenerated } from "../test-factories";
import { QaForm } from "./QaForm";

// Keep the real ApiError class; replace only the network calls.
vi.mock("../api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api")>();
  return { ...actual, generateQuery: vi.fn(), saveItem: vi.fn() };
});
const mockedGenerate = vi.mocked(generateQuery);
const mockedSave = vi.mocked(saveItem);

beforeEach(() => {
  mockedGenerate.mockReset();
  mockedSave.mockReset();
});

async function fillInputs(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("Artist"), "Björk");
  await user.type(screen.getByLabelText("Topic"), "Homogenic");
  await user.type(screen.getByLabelText("Passage"), "Released in 1997.");
}

describe("QaForm clear form", () => {
  it("sits left of Generate, which is at the right end, and is unavailable while the form is empty", async () => {
    const user = userEvent.setup();
    render(<QaForm onSaved={vi.fn()} />);
    const clear = screen.getByRole("button", { name: "Clear form" });
    expect(clear).toBeDisabled();
    const generate = screen.getByRole("button", { name: "Generate" });
    expect(clear.nextElementSibling).toBe(generate);
    expect(generate).toHaveClass("push-right");

    await user.type(screen.getByLabelText("Topic"), "x");
    expect(clear).toBeEnabled();
  });

  it("clears the inputs, the generated query, its details and messages, and returns to Artist", async () => {
    const user = userEvent.setup();
    mockedGenerate.mockResolvedValue(makeGenerated("When was Homogenic released?", { finishReason: "length" }));
    mockedSave.mockImplementation(async (req) => ({ ...req, id: 7, createdAt: "2026-12-08T10:00:00.000Z", batchName: null, passageId: null, sourceUrl: null }));
    render(<QaForm onSaved={vi.fn()} />);
    await fillInputs(user);
    await user.click(screen.getByRole("button", { name: "Generate" }));
    await screen.findByLabelText("Generated query");
    await user.click(screen.getByRole("button", { name: "Copy query" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText(/Saved/);

    await user.click(screen.getByRole("button", { name: "Clear form" }));

    for (const label of ["Artist", "Topic", "Passage"]) expect(screen.getByLabelText(label)).toHaveValue("");
    expect(screen.queryByLabelText("Generated query")).not.toBeInTheDocument();
    expect(screen.queryByTestId("generation-details")).not.toBeInTheDocument();
    expect(screen.queryByText(/Saved/)).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Copied" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Artist")).toHaveFocus();
    expect(screen.getByRole("button", { name: "Clear form" })).toBeDisabled();
  });

  it("clears an error message too", async () => {
    const user = userEvent.setup();
    mockedGenerate.mockRejectedValue(new ApiError(502, "The model service is unavailable."));
    render(<QaForm onSaved={vi.fn()} />);
    await fillInputs(user);
    await user.click(screen.getByRole("button", { name: "Generate" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Clear form" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("can't be used while a query is being generated, so a late result can't reappear", async () => {
    const user = userEvent.setup();
    let finish: (value: ReturnType<typeof makeGenerated>) => void = () => undefined;
    mockedGenerate.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    render(<QaForm onSaved={vi.fn()} />);
    await fillInputs(user);
    await user.click(screen.getByRole("button", { name: "Generate" }));
    expect(screen.getByRole("button", { name: "Clear form" })).toBeDisabled();

    await act(async () => finish(makeGenerated("Done?")));
    expect(screen.getByRole("button", { name: "Clear form" })).toBeEnabled();
  });
});

describe("QaForm", () => {
  it("generates a query, lets the user edit it, and saves the edited version", async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    mockedGenerate.mockResolvedValue(makeGenerated("When was Homogenic released?"));
    mockedSave.mockImplementation(async (req) => ({ ...req, id: 1, createdAt: "2026-12-08T10:00:00.000Z", batchName: null, passageId: null, sourceUrl: null }));
    render(<QaForm onSaved={onSaved} />);

    await fillInputs(user);
    await user.click(screen.getByRole("button", { name: "Generate" }));

    const queryBox = await screen.findByLabelText("Generated query");
    expect(queryBox).toHaveValue("When was Homogenic released?");

    await user.clear(queryBox);
    await user.type(queryBox, "Edited?");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(mockedSave).toHaveBeenCalledWith({
      artist: "Björk",
      topic: "Homogenic",
      passage: "Released in 1997.",
      query: "Edited?",
      // Where the question came from: the model's original wording and the call's details.
      generation: {
        generatedQuery: "When was Homogenic released?",
        provider: "openai",
        model: "gpt-5.6-luna",
        durationMs: 1234,
        inputTokens: 212,
        outputTokens: 15,
        reasoningTokens: 0,
      },
    });
    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ id: 1, query: "Edited?" }));
    expect(await screen.findByText(/Saved/)).toBeInTheDocument();
    // The inputs stay filled, so variations of the same passage are quick to save.
    expect(screen.getByLabelText("Artist")).toHaveValue("Björk");
  });

  it("disables Save while the query is empty or only whitespace", async () => {
    const user = userEvent.setup();
    mockedGenerate.mockResolvedValue(makeGenerated("Q?"));
    render(<QaForm onSaved={vi.fn()} />);

    await fillInputs(user);
    await user.click(screen.getByRole("button", { name: "Generate" }));
    const queryBox = await screen.findByLabelText("Generated query");

    await user.clear(queryBox);
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    await user.type(queryBox, "   ");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("disables Generate until all three fields have text", async () => {
    const user = userEvent.setup();
    render(<QaForm onSaved={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Generate" })).toBeDisabled();
    await fillInputs(user);
    expect(screen.getByRole("button", { name: "Generate" })).toBeEnabled();
  });

  it("shows the server's message when generation fails", async () => {
    const user = userEvent.setup();
    mockedGenerate.mockRejectedValue(new ApiError(400, "Set OPENAI_API_KEY in .env and restart the server."));
    render(<QaForm onSaved={vi.fn()} />);

    await fillInputs(user);
    await user.click(screen.getByRole("button", { name: "Generate" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Set OPENAI_API_KEY in .env");
  });

  it("doesn't save generation details for inputs the question wasn't generated from", async () => {
    const user = userEvent.setup();
    mockedGenerate.mockResolvedValue(makeGenerated("When was Homogenic released?"));
    mockedSave.mockImplementation(async (req) => ({ ...req, id: 1, createdAt: "2026-12-08T10:00:00.000Z", batchName: null, passageId: null, sourceUrl: null }));
    render(<QaForm onSaved={vi.fn()} />);

    await fillInputs(user);
    await user.click(screen.getByRole("button", { name: "Generate" }));
    expect(await screen.findByTestId("generation-details")).toBeInTheDocument();

    // Changing an input after Generate: the details now describe a different passage.
    await user.type(screen.getByLabelText("Passage"), " It was her third album.");
    expect(screen.queryByTestId("generation-details")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(mockedSave).toHaveBeenCalledWith(expect.objectContaining({ generation: null }));
  });

  it("disables Regenerate when an input has been emptied", async () => {
    const user = userEvent.setup();
    mockedGenerate.mockResolvedValue(makeGenerated("Q?"));
    render(<QaForm onSaved={vi.fn()} />);

    await fillInputs(user);
    await user.click(screen.getByRole("button", { name: "Generate" }));
    await screen.findByLabelText("Generated query");

    await user.clear(screen.getByLabelText("Topic"));
    expect(screen.getByRole("button", { name: "Regenerate" })).toBeDisabled();
  });

  it("orders the result buttons Copy query, Regenerate, then Save at the right end", async () => {
    const user = userEvent.setup();
    mockedGenerate.mockResolvedValue(makeGenerated("Q?"));
    render(<QaForm onSaved={vi.fn()} />);

    await fillInputs(user);
    await user.click(screen.getByRole("button", { name: "Generate" }));
    const save = await screen.findByRole("button", { name: "Save" });
    const row = save.parentElement;
    expect(row).not.toBeNull();
    const names = Array.from(row?.querySelectorAll("button") ?? []).map((el) => el.getAttribute("aria-label") ?? el.textContent);
    expect(names).toEqual(["Copy query", "Regenerate", "Save"]);
    expect(save).toHaveClass("push-right");
  });

  it("Regenerate asks for a new query for the same inputs", async () => {
    const user = userEvent.setup();
    mockedGenerate.mockResolvedValueOnce(makeGenerated("First?")).mockResolvedValueOnce(makeGenerated("Second?"));
    render(<QaForm onSaved={vi.fn()} />);

    await fillInputs(user);
    await user.click(screen.getByRole("button", { name: "Generate" }));
    expect(await screen.findByLabelText("Generated query")).toHaveValue("First?");

    await user.click(screen.getByRole("button", { name: "Regenerate" }));
    expect(await screen.findByDisplayValue("Second?")).toBeInTheDocument();
    expect(mockedGenerate).toHaveBeenCalledTimes(2);
  });

  it("shows the model, time, and tokens under the generated question", async () => {
    const user = userEvent.setup();
    mockedGenerate.mockResolvedValue(makeGenerated("Q?", { reasoningTokens: 64, cachedTokens: 128 }));
    render(<QaForm onSaved={vi.fn()} />);
    await fillInputs(user);
    await user.click(screen.getByRole("button", { name: "Generate" }));

    expect(await screen.findByTestId("generation-details")).toHaveTextContent(
      "gpt-5.6-luna · 1.2 s · 212 in / 15 out tokens · 64 reasoning · 128 cached",
    );
  });

  it("leaves out token counts OpenAI didn't report", async () => {
    const user = userEvent.setup();
    mockedGenerate.mockResolvedValue(
      makeGenerated("Q?", { inputTokens: null, outputTokens: null, reasoningTokens: null, cachedTokens: null }),
    );
    render(<QaForm onSaved={vi.fn()} />);
    await fillInputs(user);
    await user.click(screen.getByRole("button", { name: "Generate" }));

    expect(await screen.findByTestId("generation-details")).toHaveTextContent(/^gpt-5.6-luna · 1.2 s$/);
  });

  it("warns when the model's answer was cut off", async () => {
    const user = userEvent.setup();
    mockedGenerate.mockResolvedValue(makeGenerated("When was", { finishReason: "length" }));
    render(<QaForm onSaved={vi.fn()} />);
    await fillInputs(user);
    await user.click(screen.getByRole("button", { name: "Generate" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/cut off/);
  });

  describe("copy button", () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    async function generateWith(user: ReturnType<typeof userEvent.setup>) {
      mockedGenerate.mockResolvedValue(makeGenerated("When was Homogenic released?"));
      render(<QaForm onSaved={vi.fn()} />);
      await fillInputs(user);
      await user.click(screen.getByRole("button", { name: "Generate" }));
      return screen.findByLabelText("Generated query");
    }

    it("is not shown before anything is generated", () => {
      render(<QaForm onSaved={vi.fn()} />);
      expect(screen.queryByRole("button", { name: "Copy query" })).not.toBeInTheDocument();
    });

    it("copies the question as currently edited, and confirms it", async () => {
      const user = userEvent.setup(); // installs a stand-in clipboard
      const queryBox = await generateWith(user);
      await user.clear(queryBox);
      await user.type(queryBox, "Edited?");

      await user.click(screen.getByRole("button", { name: "Copy query" }));

      expect(await navigator.clipboard.readText()).toBe("Edited?");
      expect(screen.getByRole("button", { name: "Copied" })).toBeInTheDocument();
    });

    it("goes back to Copy query after two seconds", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      await generateWith(user);

      await user.click(screen.getByRole("button", { name: "Copy query" }));
      expect(screen.getByRole("button", { name: "Copied" })).toBeInTheDocument();

      await act(() => vi.advanceTimersByTimeAsync(2000));
      expect(screen.getByRole("button", { name: "Copy query" })).toBeInTheDocument();
    });

    it("goes back to Copy query as soon as the question is edited", async () => {
      const user = userEvent.setup();
      const queryBox = await generateWith(user);

      await user.click(screen.getByRole("button", { name: "Copy query" }));
      await user.type(queryBox, "!");

      expect(screen.getByRole("button", { name: "Copy query" })).toBeInTheDocument();
    });

    it("explains what to do when the browser blocks the clipboard", async () => {
      const user = userEvent.setup();
      await generateWith(user);
      vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new DOMException("Denied", "NotAllowedError"));

      await user.click(screen.getByRole("button", { name: "Copy query" }));

      expect(await screen.findByRole("alert")).toHaveTextContent("select the question and press Ctrl+C");
    });
  });
});

describe("QaForm prefilled from a batch row", () => {
  const row = { artist: "Rosalía", topic: "Motomami", passage: "Motomami salió en 2022." };
  const generation = {
    generatedQuery: "¿Cuándo salió Motomami?",
    provider: "openai" as const,
    model: "gpt-5.6-luna",
    durationMs: 900,
    inputTokens: 200,
    outputTokens: 12,
    reasoningTokens: 0,
  };
  const savedItem = (req: Parameters<typeof saveItem>[0]) => ({
    ...req,
    id: 57,
    createdAt: "2026-12-14T10:00:00.000Z",
    batchName: "Lote 1",
    passageId: null, sourceUrl: null,
  });

  it("starts with the row's fields filled in, ready to generate", () => {
    render(<QaForm onSaved={vi.fn()} initial={{ ...row, query: null, generation: null }} save={vi.fn()} resetLabel="Reset row" />);
    expect(screen.getByLabelText("Artist")).toHaveValue("Rosalía");
    expect(screen.getByLabelText("Topic")).toHaveValue("Motomami");
    expect(screen.getByLabelText("Passage")).toHaveValue("Motomami salió en 2022.");
    expect(screen.getByRole("button", { name: "Generate" })).toBeEnabled();
    expect(screen.queryByLabelText("Generated query")).not.toBeInTheDocument();
  });

  it("saves through the save it was given, not to the collection directly", async () => {
    const user = userEvent.setup();
    const save = vi.fn(async (req: Parameters<typeof saveItem>[0]) => savedItem(req));
    const onSaved = vi.fn();
    mockedGenerate.mockResolvedValue(makeGenerated("¿Cuándo salió Motomami?"));
    render(<QaForm onSaved={onSaved} initial={{ ...row, query: null, generation: null }} save={save} resetLabel="Reset row" />);

    await user.click(screen.getByRole("button", { name: "Generate" }));
    await user.click(await screen.findByRole("button", { name: "Save" }));
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ ...row, query: "¿Cuándo salió Motomami?" }));
    expect(mockedSave).not.toHaveBeenCalled();
    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ id: 57 }));
  });

  it("shows a saved row's question, and saving it again keeps its model info", async () => {
    const user = userEvent.setup();
    const save = vi.fn(async (req: Parameters<typeof saveItem>[0]) => savedItem(req));
    render(<QaForm onSaved={vi.fn()} initial={{ ...row, query: "¿Cuándo salió?", generation }} save={save} resetLabel="Reset row" />);

    expect(screen.getByLabelText("Generated query")).toHaveValue("¿Cuándo salió?");
    await user.type(screen.getByLabelText("Generated query"), " (2022)");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ query: "¿Cuándo salió? (2022)", generation }));
  });

  it("drops the saved model info once an input changes", async () => {
    const user = userEvent.setup();
    const save = vi.fn(async (req: Parameters<typeof saveItem>[0]) => savedItem(req));
    render(<QaForm onSaved={vi.fn()} initial={{ ...row, query: "¿Cuándo salió?", generation }} save={save} resetLabel="Reset row" />);

    await user.type(screen.getByLabelText("Topic"), " (álbum)");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ topic: "Motomami (álbum)", generation: null }));
  });

  it("the reset button puts the row's own values back", async () => {
    const user = userEvent.setup();
    mockedGenerate.mockResolvedValue(makeGenerated("Q?"));
    render(<QaForm onSaved={vi.fn()} initial={{ ...row, query: null, generation: null }} save={vi.fn()} resetLabel="Reset row" />);

    await user.clear(screen.getByLabelText("Artist"));
    await user.type(screen.getByLabelText("Artist"), "Otra");
    await user.click(screen.getByRole("button", { name: "Generate" }));
    await screen.findByLabelText("Generated query");

    await user.click(screen.getByRole("button", { name: "Reset row" }));
    expect(screen.getByLabelText("Artist")).toHaveValue("Rosalía");
    expect(screen.queryByLabelText("Generated query")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Clear form" })).not.toBeInTheDocument();
  });
});
