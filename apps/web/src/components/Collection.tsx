import type { QaItem } from "@backquery/shared";

type Props = {
  /** Newest first. `readonly`: this component only displays the list, it never changes it. */
  items: readonly QaItem[];
};

const PASSAGE_PREVIEW = 120;

function preview(text: string): string {
  return text.length > PASSAGE_PREVIEW ? `${text.slice(0, PASSAGE_PREVIEW)}…` : text;
}

function savedOn(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export function Collection({ items }: Props) {
  return (
    <section className="collection">
      <div className="collection-header">
        <h2>Saved collection ({items.length})</h2>
        {items.length > 0 && (
          <div className="actions">
            <a className="button-link" href="/api/items.csv" download>
              Export CSV
            </a>
            {/* JSON Lines: one record per line, the same fields as the CSV, for ML tools. */}
            <a className="button-link" href="/api/items.jsonl" download>
              Export JSONL
            </a>
          </div>
        )}
      </div>

      {items.length === 0 ? (
        <p className="hint">Nothing saved yet.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Artist</th>
                <th>Topic</th>
                <th>Passage</th>
                <th>Query</th>
                <th>Saved</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td>{item.artist}</td>
                  <td>{item.topic}</td>
                  <td className="content-text" title={item.passage}>
                    {preview(item.passage)}
                  </td>
                  <td className="content-text">
                    {item.query}
                    {item.generation !== null && (
                      <div className="hint" title={`Model's original: ${item.generation.generatedQuery}`}>
                        {item.generation.model}
                        {item.generation.generatedQuery !== item.query && " · edited"}
                      </div>
                    )}
                  </td>
                  <td className="saved-on">
                    {savedOn(item.createdAt)}
                    {item.batchName !== null && <div className="hint">Batch: {item.batchName}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
