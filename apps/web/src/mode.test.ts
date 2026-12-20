import { describe, expect, it } from "vitest";
import { loadMode, MODE_LABELS, MODE_STORAGE_KEY, MODES, parseMode, saveMode } from "./mode";

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    data,
  };
}

describe("mode", () => {
  it("offers Studio mode first, then Flashcard mode, then Batch mode", () => {
    expect(MODES).toEqual(["studio", "flashcards", "batch"]);
    expect(MODES.map((m) => MODE_LABELS[m])).toEqual(["Studio mode", "Flashcard mode", "Batch mode"]);
  });

  it("starts in Studio mode when nothing is saved", () => {
    expect(loadMode(memoryStorage())).toBe("studio");
  });

  it("remembers the chosen mode", () => {
    const storage = memoryStorage();
    saveMode(storage, "flashcards");
    expect(storage.data.get(MODE_STORAGE_KEY)).toBe("flashcards");
    expect(loadMode(storage)).toBe("flashcards");
  });

  it("ignores a saved value it doesn't recognise", () => {
    expect(loadMode(memoryStorage({ [MODE_STORAGE_KEY]: "quiz" }))).toBe("studio");
    expect(parseMode("flashcards")).toBe("flashcards");
    expect(parseMode(42)).toBeNull();
  });
});
