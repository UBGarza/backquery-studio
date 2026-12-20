import type { QaInput } from "@backquery/shared";
import type { RefObject } from "react";

/** The address of the examples page: a link to it is just href="#examples". */
export const EXAMPLES_HASH = "#examples";

type Example = QaInput & { title: string };

/** What to type in the form's three fields. Passages can be in any language. */
export const EXAMPLES: readonly Example[] = [
  {
    title: "A passage in Spanish",
    artist: "J Balvin",
    topic: "Gira",
    passage:
      "La gira norteamericana «Back to the Rayo 2025» de J Balvin recorrerá 27 ciudades de Estados Unidos y Canadá. Comenzará el 20 de marzo en el State Farm Arena de Atlanta e incluirá una presentación el 16 de mayo en el Climate Pledge Arena de Seattle.",
  },
  {
    title: "A passage in English",
    artist: "Bruce Springsteen",
    topic: "Tour 2026",
    passage:
      "The Land of Hope and Dreams American Tour was a 20-show North American tour featuring Bruce Springsteen, the E Street Band, and guest musician Tom Morello. It began on March 31, 2026, in Minneapolis, Minnesota.",
  },
];

type Props = {
  onBack: () => void;
  /** Focused when the page opens, so keyboard and screen-reader users start at the top of it. */
  headingRef: RefObject<HTMLHeadingElement | null>;
};

/** A full page in place of the form (not a pop-up), one card per example, one line per field. */
export function Examples({ onBack, headingRef }: Props) {
  return (
    <section id="examples" className="examples" aria-labelledby="examples-heading">
      <button type="button" className="back-button" onClick={onBack}>
        ← Back to the form
      </button>
      <h2 id="examples-heading" ref={headingRef} tabIndex={-1}>
        Examples
      </h2>
      <p className="hint examples-intro">
        Enter each field as shown, then click Generate. The topic helps narrow down what the passage is about.
      </p>
      {EXAMPLES.map((example, i) => (
        <article key={example.title} className="flashcard example-card" aria-labelledby={`example-${i}`}>
          <h3 id={`example-${i}`}>{example.title}</h3>
          <dl className="card-fields">
            <dt>Artist</dt>
            <dd>{example.artist}</dd>
            <dt>Topic</dt>
            <dd>{example.topic}</dd>
            <dt>Passage</dt>
            <dd className="content-text card-passage">{example.passage}</dd>
          </dl>
        </article>
      ))}
    </section>
  );
}
