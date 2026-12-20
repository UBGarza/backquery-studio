import {
  API_KEY_VARS,
  DEFAULT_MODELS,
  MODEL_SUGGESTIONS,
  PROVIDER_LABELS,
  PROVIDERS,
  type Provider,
  type SettingsStatus,
  type UpdateSettingsRequest,
} from "@backquery/shared";
import { useEffect, useState, type Ref } from "react";
import { getSettings, updateSettings } from "../api";
import { versionLabel } from "../build-info";
import { messageFor } from "../errors";
import { MODE_LABELS, MODES, type Mode } from "../mode";
import { THEME_LABELS, THEMES, type Theme } from "../theme";

/** The dropdown's value for "a model that isn't in the list". Not a model name anyone would use. */
const OTHER = "__other__";

type Props = {
  /** The element id the Settings button points at with aria-controls. */
  id: string;
  /** Hidden sidebars stay mounted, so a half-typed model name survives closing and reopening. */
  hidden: boolean;
  mode: Mode;
  onModeChange: (mode: Mode) => void;
  theme: Theme;
  onThemeChange: (theme: Theme) => void;
  onClose: () => void;
  /** Lets the page move keyboard focus to the close button when the sidebar opens over the page. */
  closeButtonRef?: Ref<HTMLButtonElement>;
};

/** Is the saved model one of the provider's suggestions? */
function isSuggested(s: SettingsStatus): boolean {
  return MODEL_SUGGESTIONS[s.provider].includes(s.model);
}

export function SettingsSidebar({ id, hidden, mode, onModeChange, theme, onThemeChange, onClose, closeButtonRef }: Props) {
  const [status, setStatus] = useState<SettingsStatus | null>(null);
  // The "Model name" box, used for any model not in the suggestions.
  const [customModel, setCustomModel] = useState("");
  // True after picking "Other model…" until a name is saved.
  const [otherChosen, setOtherChosen] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getSettings()
      .then(show)
      .catch((err: unknown) => setError(messageFor(err)));
  }, []);

  /** Show settings from the server. A model outside the suggestions appears in the "Model name" box. */
  function show(s: SettingsStatus) {
    setStatus(s);
    setOtherChosen(false);
    setCustomModel(isSuggested(s) ? "" : s.model);
  }

  async function save(request: UpdateSettingsRequest, done: (s: SettingsStatus) => string) {
    setNote(null);
    setError(null);
    try {
      const s = await updateSettings(request);
      show(s);
      setNote(done(s));
    } catch (err: unknown) {
      setError(messageFor(err));
    }
  }

  // Send only the provider: the server brings back the model last used with it, or its default the first time.
  function chooseProvider(provider: Provider) {
    void save({ provider }, (s) => `Switched to ${PROVIDER_LABELS[s.provider]} (${s.model}) ✓`);
  }

  function saveModel(model: string) {
    if (status === null) return;
    void save({ provider: status.provider, model: model.trim() }, () => "Model saved ✓");
  }

  // A listed model is saved as soon as it's picked (like the provider). "Other model…" only opens the box.
  function chooseFromList(value: string) {
    setNote(null);
    if (value === OTHER) {
      setOtherChosen(true);
      return;
    }
    saveModel(value);
  }

  const showOther = status !== null && (otherChosen || !isSuggested(status));

  return (
    <aside id={id} className="sidebar" hidden={hidden} aria-label="Settings">
      <div className="sidebar-header">
        <h2>Settings</h2>
        <button
          ref={closeButtonRef}
          type="button"
          className="icon-button"
          aria-label="Close settings"
          title="Close settings"
          onClick={onClose}
        >
          «
        </button>
      </div>

      <fieldset className="mode-picker">
        <legend>Mode</legend>
        {MODES.map((m) => (
          <label key={m} className="radio">
            <input type="radio" name="mode" value={m} checked={mode === m} onChange={() => onModeChange(m)} />
            {MODE_LABELS[m]}
          </label>
        ))}
      </fieldset>

      <fieldset className="theme-picker">
        <legend>Theme</legend>
        {THEMES.map((t) => (
          <label key={t} className="radio">
            <input
              type="radio"
              name="theme"
              value={t}
              checked={theme === t}
              onChange={() => onThemeChange(t)}
            />
            {THEME_LABELS[t]}
          </label>
        ))}
      </fieldset>

      {status === null ? (
        <p className="hint">Loading…</p>
      ) : (
        <>
          <fieldset className="provider-picker">
            <legend>Provider</legend>
            {PROVIDERS.map((p) => (
              <label key={p} className="radio">
                <input
                  type="radio"
                  name="provider"
                  value={p}
                  checked={status.provider === p}
                  onChange={() => chooseProvider(p)}
                />
                {PROVIDER_LABELS[p]}
                {status.hasApiKey[p] ? "" : " (no key)"}
              </label>
            ))}
          </fieldset>

          <h3>API key</h3>
          {status.hasApiKey[status.provider] ? (
            <p className="alert success">✓ Key loaded from {API_KEY_VARS[status.provider]}</p>
          ) : (
            <p className="alert warning">
              No API key: add {API_KEY_VARS[status.provider]} to .env and restart the server.
            </p>
          )}

          <label htmlFor="model">Model</label>
          <select id="model" value={showOther ? OTHER : status.model} onChange={(e) => chooseFromList(e.target.value)}>
            {MODEL_SUGGESTIONS[status.provider].map((m) => (
              <option key={m} value={m}>
                {m === DEFAULT_MODELS[status.provider] ? `${m} (default)` : m}
              </option>
            ))}
            <option value={OTHER}>Other model…</option>
          </select>

          {showOther && (
            <>
              <label htmlFor="custom-model">Model name</label>
              <input
                id="custom-model"
                value={customModel}
                placeholder={`e.g. ${DEFAULT_MODELS[status.provider]}`}
                onChange={(e) => {
                  setCustomModel(e.target.value);
                  setNote(null);
                }}
              />
              <button type="button" disabled={customModel.trim() === ""} onClick={() => saveModel(customModel)}>
                Save model
              </button>
            </>
          )}
        </>
      )}

      {note !== null && <p className="hint">{note}</p>}
      {error !== null && (
        <p role="alert" className="alert error">
          {error}
        </p>
      )}

      <section className="about" aria-labelledby="about-heading">
        <h3 id="about-heading">About</h3>
        <p>{versionLabel()}</p>
        {status !== null && (
          <p>
            Database: <span className="about-value">{status.database}</span>
          </p>
        )}
        <p>
          {/* True to the code: only /api/generate calls out, with these three fields. */}
          Generate sends the artist, topic and passage to {status === null ? "the chosen provider" : PROVIDER_LABELS[status.provider]}.
        </p>
        <p>
          Backquery Studio is released under the{" "}
          <a href="/licenses/backquery-studio-MIT.txt" target="_blank" rel="noreferrer">
            MIT License
          </a>
          . Fonts:{" "}
          <a href="/licenses/archivo-OFL.txt" target="_blank" rel="noreferrer">
            Archivo
          </a>{" "}
          and{" "}
          <a href="/licenses/source-serif-4-OFL.txt" target="_blank" rel="noreferrer">
            Source Serif 4
          </a>
          , under the SIL Open Font License 1.1.
        </p>
      </section>
    </aside>
  );
}
