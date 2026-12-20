import type { BatchDetail, BatchRow, QaItem } from "@backquery/shared";
import { useEffect, useState } from "react";
import { batchExportUrl, getBatch, saveBatchRow } from "../api";
import { messageFor } from "../errors";
import { QaForm, type FormStart } from "./QaForm";

type Props = {
  batchId: number;
  /** Back to the list of batches. */
  onBack: () => void;
  /** Called after a row is saved, so the page can refresh the collection. */
  onSaved: (item: QaItem) => void;
};

/** Whether saving moves on to the next unfinished row. On unless turned off; remembered in this browser. */
export const ADVANCE_STORAGE_KEY = "backquery.batch.advance";

/**
 * The next row without a saved record after row `from`, wrapping around; `from` itself is checked last.
 * Pass -1 to search from the first row. Null when every row is done.
 */
export function nextUnfinished(rows: readonly BatchRow[], from: number): number | null {
  for (let step = 1; step <= rows.length; step++) {
    const i = (from + step + rows.length) % rows.length;
    if (rows[i]?.item === null) return i;
  }
  return null;
}

/** A row's starting values: what was saved from it, if anything, otherwise the fields as uploaded. */
function startOf(row: BatchRow): FormStart {
  const source = row.item ?? row;
  return {
    artist: source.artist,
    topic: source.topic,
    passage: source.passage,
    query: row.item?.query ?? null,
    generation: row.item?.generation ?? null,
  };
}

export function BatchWorkspace({ batchId, onBack, onSaved }: Props) {
  const [batch, setBatch] = useState<BatchDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  const [advance, setAdvance] = useState(() => localStorage.getItem(ADVANCE_STORAGE_KEY) !== "off");

  useEffect(() => {
    getBatch(batchId)
      .then((loaded) => {
        setBatch(loaded);
        setIndex(nextUnfinished(loaded.rows, -1) ?? 0);
      })
      .catch((err: unknown) => setLoadError(messageFor(err)));
  }, [batchId]);

  // The same header while loading and after, so the back button stays the same element throughout.
  const head = (
    <div className="batch-head">
      <button type="button" className="back-button" onClick={onBack}>
        ← All batches
      </button>
      {/* Downloads <batch name>.csv or .jsonl: every row in file order, with a blank query for rows not saved yet. */}
      {batch !== null && (
        <div className="actions">
          <a className="button-link" href={batchExportUrl(batchId)} download>
            Export CSV
          </a>
          <a className="button-link" href={batchExportUrl(batchId, "jsonl")} download>
            Export JSONL
          </a>
        </div>
      )}
    </div>
  );

  if (batch === null) {
    return (
      <section className="batch-workspace" aria-label="Batch">
        {head}
        {loadError !== null && (
          <p role="alert" className="alert error">
            Could not open the batch: {loadError}
          </p>
        )}
      </section>
    );
  }

  const loaded = batch;
  const rows = loaded.rows;
  const count = rows.length;
  const row = rows[index];
  const upcoming = nextUnfinished(rows, index);

  function goTo(next: number) {
    setIndex(next);
    setNote(null);
  }

  function chooseAdvance(on: boolean) {
    setAdvance(on);
    localStorage.setItem(ADVANCE_STORAGE_KEY, on ? "on" : "off");
  }

  function handleSaved(item: QaItem) {
    const savedIndex = index;
    const updated = rows.map((r, i) => (i === savedIndex ? { ...r, item } : r));
    setBatch({ ...loaded, rows: updated, done: updated.filter((r) => r.item !== null).length });
    onSaved(item);
    if (!advance) return;

    const next = nextUnfinished(updated, savedIndex);
    const saved = `Saved row ${savedIndex + 1} as record #${item.id}.`;
    if (next === null) {
      setNote(`${saved} Every row in this batch is done.`);
    } else {
      setIndex(next);
      setNote(`${saved} Now on row ${next + 1}.`);
    }
  }

  return (
    <section className="batch-workspace" aria-label="Batch">
      {head}
      <h2>{batch.name}</h2>
      <p className="hint batch-progress">{`${batch.done.toLocaleString()} of ${batch.total.toLocaleString()} done.`}</p>

      <div className="flashcard-nav batch-nav">
        <button
          type="button"
          className="icon-button"
          aria-label="Previous row"
          title="Previous row"
          disabled={count < 2}
          onClick={() => goTo((index - 1 + count) % count)}
        >
          ←
        </button>
        <span className="flashcard-count" aria-live="polite">
          Row {index + 1} of {count}
        </span>
        <button
          type="button"
          className="icon-button"
          aria-label="Next row"
          title="Next row"
          disabled={count < 2}
          onClick={() => goTo((index + 1) % count)}
        >
          →
        </button>
        <button type="button" className="next-unfinished" disabled={upcoming === null} onClick={() => upcoming !== null && goTo(upcoming)}>
          Next unfinished
        </button>
      </div>

      <label className="radio">
        <input type="checkbox" checked={advance} onChange={(e) => chooseAdvance(e.target.checked)} />
        After saving, go to the next unfinished row
      </label>

      <p role="status" className="alert success batch-note">
        {note}
      </p>

      {row !== undefined && (
        <>
          <p className="hint row-status">
            {row.item === null ? "Not saved yet." : `Saved as record #${row.item.id}. Saving again updates it.`}
          </p>
          <QaForm
            // A new key for each row: the form starts fresh from that row's values.
            key={row.position}
            initial={startOf(row)}
            save={(req) => saveBatchRow(batchId, row.position, req)}
            resetLabel="Reset row"
            onSaved={handleSaved}
          />
        </>
      )}
    </section>
  );
}
