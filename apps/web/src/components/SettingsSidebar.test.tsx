import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SettingsStatus } from "@backquery/shared";
import { getSettings, updateSettings } from "../api";
import type { Mode } from "../mode";
import type { Theme } from "../theme";
import { SettingsSidebar } from "./SettingsSidebar";

vi.mock("../api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api")>();
  return { ...actual, getSettings: vi.fn(), updateSettings: vi.fn() };
});
const mockedGet = vi.mocked(getSettings);
const mockedUpdate = vi.mocked(updateSettings);

function renderSidebar(props: Partial<Parameters<typeof SettingsSidebar>[0]> = {}) {
  const onThemeChange = vi.fn<(theme: Theme) => void>();
  const onModeChange = vi.fn<(mode: Mode) => void>();
  const onClose = vi.fn<() => void>();
  render(
    <SettingsSidebar
      id="settings"
      hidden={false}
      mode="studio"
      onModeChange={onModeChange}
      theme="light"
      onThemeChange={onThemeChange}
      onClose={onClose}
      {...props}
    />,
  );
  return { onThemeChange, onModeChange, onClose };
}

/** Settings as the server reports them: OpenAI chosen, with only an OpenAI key, unless overridden. */
function status(overrides: Partial<SettingsStatus> = {}): SettingsStatus {
  return { provider: "openai", model: "gpt-5.6-luna", hasApiKey: { openai: true, anthropic: false }, database: "backquery_db", ...overrides };
}

beforeEach(() => {
  mockedGet.mockReset();
  mockedUpdate.mockReset();
});

describe("SettingsSidebar", () => {
  it("says the key is loaded, without any field to type a key into", async () => {
    mockedGet.mockResolvedValue(status());
    renderSidebar();
    expect(await screen.findByText(/Key loaded from OPENAI_API_KEY/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/api key/i)).not.toBeInTheDocument();
  });

  it("explains how to add a key when none is loaded", async () => {
    mockedGet.mockResolvedValue(status({ hasApiKey: { openai: false, anthropic: false } }));
    renderSidebar();
    expect(await screen.findByText(/add OPENAI_API_KEY to \.env and restart/)).toBeInTheDocument();
  });

  it("shows the chosen provider, and marks a provider that has no key", async () => {
    mockedGet.mockResolvedValue(status());
    renderSidebar();
    expect(await screen.findByRole("radio", { name: "OpenAI" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Anthropic (no key)" })).not.toBeChecked();
  });

  it("switching provider sends only the provider (the server picks its model), and shows its key status", async () => {
    const user = userEvent.setup();
    mockedGet.mockResolvedValue(status({ hasApiKey: { openai: true, anthropic: true } }));
    mockedUpdate.mockResolvedValue(
      status({ provider: "anthropic", model: "claude-opus-5-5", hasApiKey: { openai: true, anthropic: true } }),
    );
    renderSidebar();

    await user.click(await screen.findByRole("radio", { name: "Anthropic" }));

    expect(mockedUpdate).toHaveBeenCalledWith({ provider: "anthropic" });
    expect(await screen.findByText(/Key loaded from ANTHROPIC_API_KEY/)).toBeInTheDocument();
    expect(screen.getByLabelText("Model")).toHaveValue("claude-opus-5-5");
    expect(screen.getByRole("radio", { name: "Anthropic" })).toBeChecked();
  });

  it("explains which key to add for the chosen provider", async () => {
    mockedGet.mockResolvedValue(status({ provider: "anthropic", model: "claude-opus-5-5" }));
    renderSidebar();
    expect(await screen.findByText(/add ANTHROPIC_API_KEY to \.env and restart/)).toBeInTheDocument();
  });

it("lists every suggested model for the provider, marks the default, and offers Other model…", async () => {
    mockedGet.mockResolvedValue(status({ provider: "anthropic", model: "claude-opus-5-5" }));
    renderSidebar();
    const select = await screen.findByRole("combobox", { name: "Model" });
    const labels = Array.from(select.querySelectorAll("option"), (o) => o.textContent);
    expect(labels).toEqual(["claude-opus-5-5 (default)", "claude-sonnet-5-5", "claude-haiku-5-5", "Other model…"]);
    expect(select).toHaveValue("claude-opus-5-5");
    expect(screen.queryByLabelText("Model name")).not.toBeInTheDocument();
  });

  it("saves a listed model as soon as it is chosen", async () => {
    const user = userEvent.setup();
    mockedGet.mockResolvedValue(status());
    mockedUpdate.mockResolvedValue(status({ model: "gpt-5.6-sol" }));
    renderSidebar();

    await user.selectOptions(await screen.findByRole("combobox", { name: "Model" }), "gpt-5.6-sol");

    expect(mockedUpdate).toHaveBeenCalledWith({ provider: "openai", model: "gpt-5.6-sol" });
    expect(await screen.findByText(/Model saved/)).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Model" })).toHaveValue("gpt-5.6-sol");
  });

  it("Other model… shows a box for any model name, saved with Save model", async () => {
    const user = userEvent.setup();
    mockedGet.mockResolvedValue(status());
    mockedUpdate.mockResolvedValue(status({ model: "gpt-7-preview" }));
    renderSidebar();

    await user.selectOptions(await screen.findByRole("combobox", { name: "Model" }), "Other model…");
    expect(mockedUpdate).not.toHaveBeenCalled();
    const save = screen.getByRole("button", { name: "Save model" });
    expect(save).toBeDisabled();

    await user.type(screen.getByLabelText("Model name"), " gpt-7-preview ");
    await user.click(save);

    expect(mockedUpdate).toHaveBeenCalledWith({ provider: "openai", model: "gpt-7-preview" });
    expect(await screen.findByText(/Model saved/)).toBeInTheDocument();
    expect(screen.getByLabelText("Model name")).toHaveValue("gpt-7-preview");
  });

  it("shows a saved model that isn't in the list as Other model…, with its name", async () => {
    mockedGet.mockResolvedValue(status({ model: "gpt-7-preview" }));
    renderSidebar();
    const select = await screen.findByRole("combobox", { name: "Model" });
    expect(screen.getByRole("option", { name: "Other model…" })).toHaveProperty("selected", true);
    expect(select).not.toHaveValue("gpt-5.6-luna");
    expect(screen.getByLabelText("Model name")).toHaveValue("gpt-7-preview");
  });

  it("shows the current theme and reports a new choice", async () => {
    const user = userEvent.setup();
    mockedGet.mockResolvedValue(status());
    const { onThemeChange } = renderSidebar({ theme: "dark" });

    expect(screen.getByRole("radio", { name: "Dark" })).toBeChecked();
    await user.click(screen.getByRole("radio", { name: "Wyse terminal" }));
    expect(onThemeChange).toHaveBeenCalledWith("wyse");
  });

  it("lists the two modes first, shows the current one, and reports a new choice", async () => {
    const user = userEvent.setup();
    mockedGet.mockResolvedValue(status());
    const { onModeChange } = renderSidebar({ mode: "studio" });

    const modes = screen.getByRole("group", { name: "Mode" });
    expect(screen.getAllByRole("group")[0]).toBe(modes);
    expect(screen.getByRole("radio", { name: "Studio mode" })).toBeChecked();
    await user.click(screen.getByRole("radio", { name: "Flashcard mode" }));
    expect(onModeChange).toHaveBeenCalledWith("flashcards");
  });

  it("has a close button", async () => {
    const user = userEvent.setup();
    mockedGet.mockResolvedValue(status());
    const { onClose } = renderSidebar();
    await user.click(screen.getByRole("button", { name: "Close settings" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("SettingsSidebar About section", () => {
  it("shows the version and the database in use", async () => {
    mockedGet.mockResolvedValue(status({ database: "backquery_batch" }));
    renderSidebar();
    const about = screen.getByRole("region", { name: "About" });
    expect(about).toHaveTextContent(/Version \d+\.\d+\.\d+/);
    expect(await screen.findByText("backquery_batch")).toBeInTheDocument();
  });

  it("says what Generate sends, naming the provider chosen", async () => {
    mockedGet.mockResolvedValue(status({ provider: "anthropic", model: "claude-opus-5-5" }));
    renderSidebar();
    expect(await screen.findByText(/Generate sends the artist, topic and passage to Anthropic\./)).toBeInTheDocument();
    expect(screen.queryByText(/Everything else stays on this computer/)).not.toBeInTheDocument();
  });

  it("links to the app's license and the font licenses", () => {
    mockedGet.mockReturnValue(new Promise(() => undefined));
    renderSidebar();
    expect(screen.getByRole("link", { name: "MIT License" })).toHaveAttribute("href", "/licenses/backquery-studio-MIT.txt");
    expect(screen.getByRole("link", { name: "Archivo" })).toHaveAttribute("href", "/licenses/archivo-OFL.txt");
    expect(screen.getByRole("link", { name: "Source Serif 4" })).toHaveAttribute("href", "/licenses/source-serif-4-OFL.txt");
  });

  it("still shows the version while settings can't be loaded", async () => {
    mockedGet.mockRejectedValue(new Error("offline"));
    renderSidebar();
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "About" })).toHaveTextContent(/Version/);
  });
});
