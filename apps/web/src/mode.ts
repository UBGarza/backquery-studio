import { z } from "zod";

/**
 * The app's modes, in the order they're offered: Studio (create records), Flashcards (review them),
 * and Batch (create records from rows uploaded as a CSV).
 */
export const MODES = ["studio", "flashcards", "batch"] as const;

export type Mode = (typeof MODES)[number];

export const MODE_LABELS: Record<Mode, string> = {
  studio: "Studio mode",
  flashcards: "Flashcard mode",
  batch: "Batch mode",
};

export const MODE_STORAGE_KEY = "backquery.mode";

const ModeSchema = z.enum(MODES);

/** localStorage is outside our control (old versions, hand edits), so validate what comes back. */
export function parseMode(value: unknown): Mode | null {
  const parsed = ModeSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** The mode chosen last time, or Studio mode on a first visit. */
export function loadMode(storage: Pick<Storage, "getItem">): Mode {
  return parseMode(storage.getItem(MODE_STORAGE_KEY)) ?? "studio";
}

export function saveMode(storage: Pick<Storage, "setItem">, mode: Mode): void {
  storage.setItem(MODE_STORAGE_KEY, mode);
}
