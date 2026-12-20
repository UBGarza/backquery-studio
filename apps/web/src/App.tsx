import { APP_NAME, type QaItem } from "@backquery/shared";
import { useEffect, useRef, useState } from "react";
import { listItems } from "./api";
import { Batches } from "./components/Batches";
import { BatchWorkspace } from "./components/BatchWorkspace";
import { Examples, EXAMPLES_HASH } from "./components/Examples";
import { Collection } from "./components/Collection";
import { Flashcards } from "./components/Flashcards";
import { GearIcon } from "./components/GearIcon";
import { QaForm } from "./components/QaForm";
import { SettingsSidebar } from "./components/SettingsSidebar";
import { messageFor } from "./errors";
import { loadMode, saveMode, type Mode } from "./mode";
import { applyTheme, loadTheme, saveTheme, type Theme } from "./theme";
import { mediaMatches, useMediaQuery } from "./useMediaQuery";

/** Below this width the sidebar would squeeze the form, so it opens over the page instead. */
const NARROW_SCREEN = "(max-width: 899px)";
const SIDEBAR_ID = "settings-sidebar";

export function App() {
  // The page owns the collection; the form reports saves up to it ("lifting state up").
  const [items, setItems] = useState<QaItem[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  const narrow = useMediaQuery(NARROW_SCREEN);
  const [settingsOpen, setSettingsOpen] = useState(!narrow);
  const gearRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  // Lazy initial state: the function runs once, on the first render only.
  const [theme, setTheme] = useState<Theme>(() =>
    loadTheme(localStorage, mediaMatches("(prefers-color-scheme: dark)")),
  );

  // Studio mode creates records; Flashcard mode reviews them. Remembered in this browser, like the theme.
  const [mode, setMode] = useState<Mode>(() => loadMode(localStorage));

  // The examples page replaces the page's content while the address ends in #examples, so the browser's
  // Back button returns to the form. The form stays mounted underneath (hidden), keeping what was typed.
  const [showExamples, setShowExamples] = useState(() => window.location.hash === EXAMPLES_HASH);
  // True when the examples were opened from the link (so there's a form page to go back to in history).
  const openedFromLink = useRef(false);
  const examplesHeadingRef = useRef<HTMLHeadingElement>(null);
  const examplesLinkRef = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    function onHashChange() {
      const show = window.location.hash === EXAMPLES_HASH;
      setShowExamples(show);
      if (!show) openedFromLink.current = false;
    }
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  // Move focus with the view: to the examples heading when it opens, back to the link when it closes.
  const examplesShownBefore = useRef(showExamples);
  useEffect(() => {
    if (showExamples) examplesHeadingRef.current?.focus();
    else if (examplesShownBefore.current) examplesLinkRef.current?.focus();
    examplesShownBefore.current = showExamples;
  }, [showExamples]);

  function closeExamples() {
    if (openedFromLink.current) {
      // Same as the browser's Back button: the hashchange listener above then shows the form.
      window.history.back();
      return;
    }
    // Opened straight on #examples (a bookmark): there's no form page behind it, so drop the hash in place.
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    setShowExamples(false);
  }

  const examplesLink = (
    <a ref={examplesLinkRef} className="examples-link" href={EXAMPLES_HASH} onClick={() => (openedFromLink.current = true)}>
      See examples
    </a>
  );

  // In Batch mode: the batch being worked through, or null for the list of batches.
  const [openBatch, setOpenBatch] = useState<number | null>(null);

  function chooseMode(next: Mode) {
    setMode(next);
    saveMode(localStorage, next);
  }

  /** Load (or reload) the saved collection. A batch change can rename or unlink its records' batch. */
  function loadItems() {
    listItems()
      .then((loaded) => {
        setItems(loaded);
        setLoadError(null);
      })
      .catch((err: unknown) => setLoadError(messageFor(err)));
  }

  useEffect(loadItems, []);

  // Crossing the breakpoint resets the sidebar: open beside the page when wide, closed when narrow.
  useEffect(() => {
    setSettingsOpen(!narrow);
  }, [narrow]);

  useEffect(() => {
    applyTheme(document.documentElement, theme);
  }, [theme]);

  // Remember a theme only when the user picks one. Until then, each visit follows the operating system.
  function chooseTheme(next: Theme) {
    setTheme(next);
    saveTheme(localStorage, next);
  }

  // When the sidebar opens over the page, move keyboard focus into it. This runs after React
  // has re-rendered, so the close button is visible (and focusable) by then.
  const overlayOpen = narrow && settingsOpen;
  useEffect(() => {
    if (overlayOpen) closeRef.current?.focus();
  }, [overlayOpen]);

  function closeSettings() {
    setSettingsOpen(false);
    gearRef.current?.focus();
  }

  useEffect(() => {
    if (!overlayOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") closeSettings();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [overlayOpen]);

  function handleSaved(item: QaItem) {
    // New array, newest first. React re-renders because the reference changed.
    setItems((current) => [item, ...current]);
  }

  return (
    <div className={narrow ? "layout narrow" : "layout"}>
      <header className="toolbar">
        <button
          ref={gearRef}
          type="button"
          className="icon-button"
          aria-label="Settings"
          title="Settings"
          aria-expanded={settingsOpen}
          aria-controls={SIDEBAR_ID}
          onClick={() => (settingsOpen ? closeSettings() : setSettingsOpen(true))}
        >
          <GearIcon />
        </button>
      </header>

      <SettingsSidebar
        id={SIDEBAR_ID}
        hidden={!settingsOpen}
        mode={mode}
        onModeChange={chooseMode}
        theme={theme}
        onThemeChange={chooseTheme}
        onClose={closeSettings}
        closeButtonRef={closeRef}
      />
      {overlayOpen && <div className="backdrop" aria-hidden="true" onClick={closeSettings} />}

      <main className="main">
        <h1>{APP_NAME}</h1>
        {showExamples && <Examples onBack={closeExamples} headingRef={examplesHeadingRef} />}
        {/* display: contents, so its children are laid out as if they were directly in <main>. */}
        <div className="page-content" hidden={showExamples}>
          {mode === "studio" ? (
            <>
              <p className="subtitle">
                Generate a question for a given passage about a music artist. Include the general topic to help narrow
                down the passage content. {examplesLink}
              </p>
              <QaForm onSaved={handleSaved} />
            </>
          ) : mode === "flashcards" ? (
            <p className="subtitle">Review your saved collection one card at a time. Use the arrows, or the ← and → keys.</p>
          ) : (
            <p className="subtitle">
              Upload a spreadsheet saved as CSV, with artist, topic and passage columns. Then work through it one row at a
              time, with each row's fields already filled in. {examplesLink}
            </p>
          )}
          {loadError !== null && (
            <p role="alert" className="alert error">
              Could not load the saved collection: {loadError}
            </p>
          )}
          {mode === "studio" && <Collection items={items} />}
          {mode === "flashcards" && <Flashcards items={items} />}
          {mode === "batch" &&
            (openBatch === null ? (
              <Batches onChanged={loadItems} onOpen={setOpenBatch} />
            ) : (
              <BatchWorkspace batchId={openBatch} onBack={() => setOpenBatch(null)} onSaved={loadItems} />
            ))}
        </div>
      </main>
    </div>
  );
}
