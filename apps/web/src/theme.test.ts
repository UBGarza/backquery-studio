import { beforeEach, describe, expect, it } from "vitest";
import { applyTheme, loadTheme, parseTheme, saveTheme, THEME_STORAGE_KEY } from "./theme";

beforeEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
});

describe("parseTheme", () => {
  it("accepts the three known themes", () => {
    expect(parseTheme("light")).toBe("light");
    expect(parseTheme("dark")).toBe("dark");
    expect(parseTheme("wyse")).toBe("wyse");
  });

  it("rejects anything else (old or hand-edited values in storage)", () => {
    expect(parseTheme("solarized")).toBeNull();
    expect(parseTheme(null)).toBeNull();
    expect(parseTheme(42)).toBeNull();
  });
});

describe("loadTheme", () => {
  it("uses the saved theme when there is one", () => {
    localStorage.setItem(THEME_STORAGE_KEY, "wyse");
    expect(loadTheme(localStorage, false)).toBe("wyse");
  });

  it("follows the system setting on the first visit", () => {
    expect(loadTheme(localStorage, true)).toBe("dark");
    expect(loadTheme(localStorage, false)).toBe("light");
  });

  it("ignores an invalid saved value and falls back to the system setting", () => {
    localStorage.setItem(THEME_STORAGE_KEY, "solarized");
    expect(loadTheme(localStorage, true)).toBe("dark");
  });
});

describe("saveTheme and applyTheme", () => {
  it("saves the choice so it survives a reload", () => {
    saveTheme(localStorage, "dark");
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
  });

  it("sets data-theme on <html>, which the CSS uses to pick colors", () => {
    applyTheme(document.documentElement, "wyse");
    expect(document.documentElement.dataset.theme).toBe("wyse");
  });
});
