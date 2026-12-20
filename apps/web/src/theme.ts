import { z } from "zod";

/** The themes, in the order they're offered. `as const` keeps the exact strings, not just `string[]`. */
export const THEMES = ["light", "dark", "wyse"] as const;

/** "light" | "dark" | "wyse", derived from the array, so adding a theme above updates this type. */
export type Theme = (typeof THEMES)[number];

/** What the picker shows. `Record<Theme, string>`: leave out a theme and this stops compiling. */
export const THEME_LABELS: Record<Theme, string> = {
  light: "Light",
  dark: "Dark",
  wyse: "Wyse terminal",
};

export const THEME_STORAGE_KEY = "backquery.theme";

const ThemeSchema = z.enum(THEMES);

/** localStorage is outside our control (old versions, hand edits), so validate what comes back. */
export function parseTheme(value: unknown): Theme | null {
  const parsed = ThemeSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** The saved theme, or on a first visit, the system's light/dark setting. */
export function loadTheme(storage: Pick<Storage, "getItem">, prefersDark: boolean): Theme {
  return parseTheme(storage.getItem(THEME_STORAGE_KEY)) ?? (prefersDark ? "dark" : "light");
}

export function saveTheme(storage: Pick<Storage, "setItem">, theme: Theme): void {
  storage.setItem(THEME_STORAGE_KEY, theme);
}

/** The CSS picks colors from `<html data-theme="...">`. */
export function applyTheme(root: HTMLElement, theme: Theme): void {
  root.dataset.theme = theme;
}
