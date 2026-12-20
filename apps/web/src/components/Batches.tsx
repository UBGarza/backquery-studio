import { LIMITS, type BatchSummary } from "@backquery/shared";
import { useEffect, useId, useState } from "react";
import { batchExportUrl, createBatch, deleteBatch, listBatches } from "../api";
import { decodeCsv, readBatchCsv, type BatchCsv } from "../csv-import";
import { messageFor } from "../errors";

type Props = {
  /** Called after a batch is created or deleted, so the page can refresh what depends on batches. */
  onChanged: () => void;
  /** Open a batch to work through its rows. */
  onOpen: (id: number) => void;
};

/** A file that was read without a fatal error: the rows are there, though some may need fixing. */
type Preview = Extract<BatchCsv, { ok: true }>;

/** How many problems to list before "and N more". */
const PROBLEMS_SHOWN = 10;
const PREVIEW_ROWS = 3;

function uploadedOn(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { dateStyle: "medium" });
}

const plural = (n: number, word: string) => `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;

/** Choose a CSV, check it, name the batch, create it. */
function NewBatch({ onCreated, onFileChosen }: { onCreated: (batch: BatchSummary) => void; onFileChosen: () => void }) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Changing the key gives a fresh, empty file input after a create or cancel.
  const [inputKey, setInputKey] = useState(0);
  const fileId = useId();
  const nameId = useId();

  function reset() {
    setPreview(null);
    setName("");
    setError(null);
    setInputKey((k) => k + 1);
  }

  async function readFile(file: File | undefined) {
    setPreview(null);
    setError(null);
    onFileChosen();
    if (!file) return;
    const decoded = decodeCsv(new Uint8Array(await file.arrayBuffer()));
    const result = decoded.ok ? readBatchCsv(decoded.text) : decoded;
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setPreview(result);
    setName(file.name.replace(/\.csv$/i, "").slice(0, LIMITS.batchName));
  }

  async function create() {
    if (!preview) return;
    setBusy(true);
    setError(null);
    try {
      onCreated(await createBatch({ name: name.trim(), rows: preview.rows }));
      reset();
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  const blocked = preview === null || preview.problems.length > 0 || name.trim() === "" || busy;

  return (
    <section className="batch-upload" aria-labelledby="new-batch-heading">
      <h3 id="new-batch-heading">New batch</h3>
      <div className="field">
        <label htmlFor={fileId}>CSV file</label>
        <input
          key={inputKey}
          id={fileId}
          type="file"
          accept=".csv,text/csv"
          onChange={(e) => void readFile(e.target.files?.[0])}
        />
        <p className="hint">
          The first row must name the columns artist, topic and passage. Optional passage_id and source_url columns
          are kept with each row and included in the export, but can't be edited in the app. Other columns are
          ignored. Save the file as UTF-8 so international characters such as ñ and é keep their correct encoding: if
          you're using Excel to export the CSV, choose “CSV UTF-8 (Comma delimited)”.
        </p>
      </div>

      {preview !== null && (
        <>
          <div className="field">
            <label htmlFor={nameId}>Batch name</label>
            <input
              id={nameId}
              value={name}
              maxLength={LIMITS.batchName}
              onChange={(e) => setName(e.target.value)}
            />
            <p className="hint">The export file is named after the batch.</p>
          </div>

          <p>
            {`${plural(preview.rows.length, "row")} ${preview.problems.length > 0 ? "found" : "ready"}.`}
            {preview.blankRows > 0 && ` ${plural(preview.blankRows, "blank row")} left out.`}
            {preview.ignoredColumns.length > 0 && ` Ignored columns: ${preview.ignoredColumns.join(", ")}.`}
          </p>

          {preview.problems.length > 0 && (
            <div className="alert error">
              <p>Fix these rows in your spreadsheet, then choose the file again:</p>
              <ul>
                {preview.problems.slice(0, PROBLEMS_SHOWN).map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
              {preview.problems.length > PROBLEMS_SHOWN && (
                <p>…and {plural(preview.problems.length - PROBLEMS_SHOWN, "more problem")}.</p>
              )}
            </div>
          )}

          <div className="table-wrap">
            <table>
              <caption className="hint">
                {preview.rows.length > PREVIEW_ROWS ? `First ${PREVIEW_ROWS} rows` : "Rows"}
              </caption>
              <thead>
                <tr>
                  <th>Artist</th>
                  <th>Topic</th>
                  <th>Passage</th>
                </tr>
              </thead>
              <tbody>
                {preview.rows.slice(0, PREVIEW_ROWS).map((row, i) => (
                  <tr key={i}>
                    <td>{row.artist}</td>
                    <td>{row.topic}</td>
                    <td className="content-text">{row.passage}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {error !== null && (
        <p role="alert" className="alert error">
          {error}
        </p>
      )}

      {preview !== null && (
        <div className="actions">
          <button type="button" className="primary" disabled={blocked} onClick={() => void create()}>
            {busy ? "Creating…" : "Create batch"}
          </button>
          <button type="button" disabled={busy} onClick={reset}>
            Cancel
          </button>
        </div>
      )}
    </section>
  );
}

/** Batch mode's first screen: the batches so far, and uploading a new one. */
export function Batches({ onChanged, onOpen }: Props) {
  const [batches, setBatches] = useState<BatchSummary[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<number | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    listBatches()
      .then(setBatches)
      .catch((err: unknown) => setLoadError(messageFor(err)));
  }, []);

  function handleCreated(batch: BatchSummary) {
    setBatches((current) => [batch, ...(current ?? [])]);
    setNote(`Created batch “${batch.name}” with ${plural(batch.total, "row")}.`);
    onChanged();
  }

  async function remove(batch: BatchSummary) {
    setDeleteError(null);
    try {
      await deleteBatch(batch.id);
      setBatches((current) => (current ?? []).filter((b) => b.id !== batch.id));
      setConfirming(null);
      setNote(`Deleted batch “${batch.name}”.`);
      onChanged();
    } catch (err) {
      setDeleteError(messageFor(err));
    }
  }

  return (
    <section className="batches" aria-label="Batches">
      <NewBatch onCreated={handleCreated} onFileChosen={() => setNote(null)} />

      <p role="status" className="hint batch-note">
        {note}
      </p>

      <h2>Batches{batches !== null && ` (${batches.length})`}</h2>
      {loadError !== null && (
        <p role="alert" className="alert error">
          Could not load batches: {loadError}
        </p>
      )}
      {batches !== null && batches.length === 0 && (
        <p className="hint">No batches yet. Choose a CSV file above to create one.</p>
      )}
      {batches !== null && batches.length > 0 && (
        <ul className="batch-list">
          {batches.map((batch) => (
            <li key={batch.id} className="batch-item">
              <div className="batch-summary">
                <strong className="batch-name">{batch.name}</strong>
                <span className="hint">
                  {`Uploaded ${uploadedOn(batch.createdAt)}. ${batch.done.toLocaleString()} of ${batch.total.toLocaleString()} done.`}
                </span>
              </div>
              {confirming === batch.id ? (
                <div className="batch-confirm">
                  <p>Delete “{batch.name}”? Records already saved from it stay in your collection, without the batch name.</p>
                  {deleteError !== null && (
                    <p role="alert" className="alert error">
                      {deleteError}
                    </p>
                  )}
                  <div className="actions">
                    <button type="button" className="danger" onClick={() => void remove(batch)}>
                      Delete batch
                    </button>
                    <button type="button" onClick={() => setConfirming(null)}>
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="actions">
                  <button type="button" className="primary" aria-label={`Open ${batch.name}`} onClick={() => onOpen(batch.id)}>
                    Open
                  </button>
                  <a className="button-link" href={batchExportUrl(batch.id)} download aria-label={`Export ${batch.name} as CSV`}>
                    Export CSV
                  </a>
                  <a
                    className="button-link"
                    href={batchExportUrl(batch.id, "jsonl")}
                    download
                    aria-label={`Export ${batch.name} as JSONL`}
                  >
                    Export JSONL
                  </a>
                  <button
                    type="button"
                    aria-label={`Delete ${batch.name}`}
                    onClick={() => {
                      setDeleteError(null);
                      setConfirming(batch.id);
                    }}
                  >
                    Delete
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
