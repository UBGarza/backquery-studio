import {
  LIMITS,
  type GenerateResponse,
  type GenerationRecord,
  type QaInput,
  type QaItem,
  type SaveItemRequest,
} from "@backquery/shared";
import { useRef, useState, type FormEvent } from "react";
import { generateQuery, saveItem } from "../api";
import { messageFor } from "../errors";
import { finishWarning, formatDetails, toGenerationRecord } from "../generation";
import { COPY_BLOCKED, CopyButton, useCopy } from "./CopyButton";

/** What the form starts with, and goes back to on reset. */
export type FormStart = QaInput & {
  /** A question saved earlier, or null for none yet. */
  query: string | null;
  /** Where that question came from: saved again with it unless an input changes or a new one is generated. */
  generation: GenerationRecord | null;
};

const EMPTY: FormStart = { artist: "", topic: "", passage: "", query: null, generation: null };

type Props = {
  /** Called after a record is saved, so the page can show it in the collection. */
  onSaved: (item: QaItem) => void;
  /** Starting values, such as a batch row. Without them the form starts empty (Studio mode). */
  initial?: FormStart;
  /** How to save. Without it, the record is added to the collection. */
  save?: (req: SaveItemRequest) => Promise<QaItem>;
  /** The reset button's name. It puts back the starting values; for an empty start that means clearing. */
  resetLabel?: string;
};

type Busy = "idle" | "generating" | "saving";

export function QaForm({ onSaved, initial = EMPTY, save: saveRecord = saveItem, resetLabel = "Clear form" }: Props) {
  // The form owns its values from here on. To start from other values, the page gives it a new `key`.
  const [start] = useState(initial);
  const [artist, setArtist] = useState(start.artist);
  const [topic, setTopic] = useState(start.topic);
  const [passage, setPassage] = useState(start.passage);
  // null = nothing generated yet; a string (possibly edited) once a query exists.
  const [query, setQuery] = useState<string | null>(start.query);
  // The latest model output and its details, kept unedited so Save can record where the question came from.
  const [generated, setGenerated] = useState<GenerateResponse | null>(null);
  // Where a question saved earlier came from (a batch row saved before). Replaced by `generated` once there is one.
  const [earlier, setEarlier] = useState<GenerationRecord | null>(start.generation);
  const [busy, setBusy] = useState<Busy>("idle");
  const [error, setError] = useState<string | null>(null);
  const [savedNote, setSavedNote] = useState<string | null>(null);
  const { copied, copy: copyText, reset: forgetCopied } = useCopy();
  const artistRef = useRef<HTMLInputElement>(null);

  // Changing an input after Generate means the details no longer describe these inputs, so forget them:
  // Save then records no provenance rather than the wrong provenance. The question itself stays.
  function changeInput(set: (value: string) => void, value: string) {
    set(value);
    setGenerated(null);
    setEarlier(null);
    setSavedNote(null);
  }

  const inputsFilled = artist.trim() !== "" && topic.trim() !== "" && passage.trim() !== "";
  // Anything different from the start: only then is there something for the reset button to undo.
  const changed =
    artist !== start.artist ||
    topic !== start.topic ||
    passage !== start.passage ||
    query !== start.query ||
    generated !== null ||
    earlier !== start.generation ||
    error !== null ||
    savedNote !== null;
  const canSave = busy === "idle" && query !== null && query.trim() !== "";
  const warning = generated === null ? null : finishWarning(generated.details.finishReason);

  async function generate() {
    setBusy("generating");
    setError(null);
    setSavedNote(null);
    try {
      const result = await generateQuery({ artist, topic, passage });
      setGenerated(result);
      setEarlier(null);
      setQuery(result.query);
      forgetCopied();
    } catch (err: unknown) {
      setError(messageFor(err));
    } finally {
      setBusy("idle");
    }
  }

  async function save() {
    if (query === null) return;
    setBusy("saving");
    setError(null);
    try {
      const generation = generated === null ? earlier : toGenerationRecord(generated);
      const item = await saveRecord({ artist, topic, passage, query, generation });
      setSavedNote(`Saved ✓ (record #${item.id})`);
      onSaved(item);
    } catch (err: unknown) {
      setError(messageFor(err));
    } finally {
      setBusy("idle");
    }
  }

  // If the browser blocks the clipboard, say how to copy by hand.
  async function copy() {
    if (query === null) return;
    setError((await copyText(query)) ? null : COPY_BLOCKED);
  }

  // Start over: put back the starting values (empty in Studio mode) and remove any generated query, its
  // details and any message, so nothing from the previous attempt stays on screen. Saved records aren't
  // touched. Unavailable while a request is running, so its result can't appear after the reset.
  function resetForm() {
    setArtist(start.artist);
    setTopic(start.topic);
    setPassage(start.passage);
    setQuery(start.query);
    setGenerated(null);
    setEarlier(start.generation);
    setError(null);
    setSavedNote(null);
    forgetCopied();
    artistRef.current?.focus();
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inputsFilled && busy === "idle") void generate();
  }

  return (
    <form className="qa-form" onSubmit={onSubmit}>
      <label htmlFor="artist">Artist</label>
      <input id="artist" ref={artistRef} value={artist} maxLength={LIMITS.artist} onChange={(e) => changeInput(setArtist, e.target.value)} />

      <label htmlFor="topic">Topic</label>
      <input id="topic" value={topic} maxLength={LIMITS.topic} onChange={(e) => changeInput(setTopic, e.target.value)} />

      <label htmlFor="passage">Passage</label>
      <textarea
        id="passage"
        className="content-text"
        rows={8}
        value={passage}
        maxLength={LIMITS.passage}
        onChange={(e) => changeInput(setPassage, e.target.value)}
      />
      <div className="hint">
        {passage.length.toLocaleString()} / {LIMITS.passage.toLocaleString()} characters
      </div>

      {/* Reset on the left, Generate on the right. */}
      <div className="actions">
        <button type="button" disabled={!changed || busy !== "idle"} onClick={resetForm}>
          {resetLabel}
        </button>
        <button type="submit" className="primary push-right" disabled={!inputsFilled || busy !== "idle"}>
          {busy === "generating" ? "Generating…" : "Generate"}
        </button>
      </div>

      {error !== null && (
        <div role="alert" className="alert error">
          {error}
        </div>
      )}

      {query !== null && (
        <section className="result">
          {/* The plaque: the generated question, set large and editable in place. */}
          <div className="plaque">
            <label htmlFor="query">Generated query</label>
            <textarea
              id="query"
              className="content-text"
              rows={3}
              value={query}
              maxLength={LIMITS.query}
              onChange={(e) => {
                setQuery(e.target.value);
                setSavedNote(null);
                forgetCopied();
              }}
            />
            {generated !== null && (
              <>
                <div className="hint generation-details" data-testid="generation-details">
                  {formatDetails(generated.details)}
                </div>
                {warning !== null && (
                  <div role="alert" className="alert warning">
                    {warning}
                  </div>
                )}
              </>
            )}
          </div>
          {/* Copy and Regenerate on the left, Save on the right. */}
          <div className="actions">
            <CopyButton copied={copied} label="Copy query" onClick={() => void copy()} />
            <button type="button" disabled={!inputsFilled || busy !== "idle"} onClick={() => void generate()}>
              Regenerate
            </button>
            <button type="button" className="primary push-right" disabled={!canSave} onClick={() => void save()}>
              Save
            </button>
          </div>
          {savedNote !== null && <div className="alert success">{savedNote}</div>}
        </section>
      )}
    </form>
  );
}
