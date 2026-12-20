import { PROVIDER_LABELS, type QaItem } from "@backquery/shared";
import { useEffect, useState } from "react";
import { COPY_BLOCKED, CopyButton, useCopy } from "./CopyButton";

type Props = {
  /** The saved records, newest first. Shown one at a time, read-only. */
  items: readonly QaItem[];
};

type Generation = NonNullable<QaItem["generation"]>;

/** "212 in / 15 out · 64 reasoning", leaving out what the provider didn't report. Null if it reported none. */
function tokens(g: Generation): string | null {
  const parts: string[] = [];
  if (g.inputTokens !== null && g.outputTokens !== null) {
    parts.push(`${g.inputTokens.toLocaleString()} in / ${g.outputTokens.toLocaleString()} out`);
  }
  if (g.reasoningTokens !== null) parts.push(`${g.reasoningTokens.toLocaleString()} reasoning`);
  return parts.length > 0 ? parts.join(" · ") : null;
}

/** Arrow keys move between cards, except while someone is typing or choosing in a field. */
function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
  );
}

function ModelInfo({ item }: { item: QaItem }) {
  const g = item.generation;
  return (
    <section className="model-info" aria-labelledby="model-info-heading">
      <h3 id="model-info-heading">Model info</h3>
      {g === null ? (
        <p className="hint">No model info was saved with this record.</p>
      ) : (
        <dl>
          {g.provider !== null && (
            <>
              <dt>Provider</dt>
              <dd>{PROVIDER_LABELS[g.provider]}</dd>
            </>
          )}
          <dt>Model</dt>
          <dd>{g.model}</dd>
          <dt>Response time</dt>
          <dd>{`${(g.durationMs / 1000).toFixed(1)} s`}</dd>
          {tokens(g) !== null && (
            <>
              <dt>Tokens</dt>
              <dd>{tokens(g)}</dd>
            </>
          )}
          <dt>Edited</dt>
          <dd>{g.generatedQuery === item.query ? "No" : `Yes. The model wrote: “${g.generatedQuery}”`}</dd>
        </dl>
      )}
    </section>
  );
}

export function Flashcards({ items }: Props) {
  const [position, setPosition] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const { copied, copy, reset } = useCopy();

  const count = items.length;
  // If the collection shrinks, stay on a card that exists.
  const index = count === 0 ? 0 : Math.min(position, count - 1);
  const item = items[index];

  /** Move by one card, wrapping around at either end. */
  function move(step: 1 | -1) {
    if (count < 2) return;
    setPosition((index + step + count) % count);
    setError(null);
    reset();
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey || isTyping(event.target)) return;
      if (event.key === "ArrowRight") move(1);
      if (event.key === "ArrowLeft") move(-1);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  });

  async function copyQuery(query: string) {
    setError((await copy(query)) ? null : COPY_BLOCKED);
  }

  return (
    <section className="flashcards" aria-label="Flashcards">
      {item === undefined ? (
        <p className="hint">Nothing saved yet. Switch to Studio mode in Settings to create records.</p>
      ) : (
        <>
          <div className="flashcard-nav">
            <button type="button" className="icon-button" aria-label="Previous card" title="Previous card" disabled={count < 2} onClick={() => move(-1)}>
              ←
            </button>
            <span className="flashcard-count" aria-live="polite">
              {index + 1} of {count}
            </span>
            <button type="button" className="icon-button" aria-label="Next card" title="Next card" disabled={count < 2} onClick={() => move(1)}>
              →
            </button>
          </div>

          <article className="flashcard">
            <dl className="card-fields" data-testid="card-fields">
              <dt>Artist</dt>
              <dd>{item.artist}</dd>
              <dt>Topic</dt>
              <dd>{item.topic}</dd>
              <dt>Query</dt>
              <dd className="content-text card-query">
                <span>{item.query}</span>
                <CopyButton copied={copied} label="Copy query" onClick={() => void copyQuery(item.query)} />
              </dd>
              <dt>Passage</dt>
              <dd className="content-text card-passage">{item.passage}</dd>
            </dl>
            {error !== null && (
              <p role="alert" className="alert error">
                {error}
              </p>
            )}
            {item.batchName !== null && <p className="hint card-batch">Saved from batch “{item.batchName}”</p>}
            <ModelInfo item={item} />
          </article>
        </>
      )}
    </section>
  );
}
