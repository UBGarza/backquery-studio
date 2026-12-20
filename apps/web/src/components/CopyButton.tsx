import { useEffect, useRef, useState } from "react";
import { CheckIcon, CopyIcon } from "./CopyIcon";

/** How long the copy button shows "Copied" before going back. */
const COPIED_FOR_MS = 2000;

export const COPY_BLOCKED =
  "The browser blocked clipboard access, so select the question and press Ctrl+C (⌘C on a Mac).";

/**
 * Copying text to the clipboard, with a "Copied" state that lasts two seconds.
 * `copy` resolves to false when the browser blocks the clipboard: the API exists only on secure pages
 * (https, or localhost), so it's missing over plain http from another device, and a browser can also refuse.
 */
export function useCopy() {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function clearTimer() {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  }

  // Don't leave a timer running after the component is gone.
  useEffect(() => () => clearTimer(), []);

  /** Back to the copy icon, e.g. when the text changes. */
  function reset() {
    clearTimer();
    setCopied(false);
  }

  async function copy(text: string): Promise<boolean> {
    try {
      if (typeof navigator.clipboard?.writeText !== "function") throw new Error("clipboard unavailable");
      await navigator.clipboard.writeText(text);
      clearTimer();
      setCopied(true);
      timer.current = setTimeout(() => setCopied(false), COPIED_FOR_MS);
      return true;
    } catch {
      reset();
      return false;
    }
  }

  return { copied, copy, reset };
}

type Props = {
  copied: boolean;
  onClick: () => void;
  /** What the button copies, e.g. "Copy query". */
  label: string;
};

/** The copy icon button, which turns into a check mark while `copied` is true. */
export function CopyButton({ copied, onClick, label }: Props) {
  return (
    <>
      <button
        type="button"
        className="icon-button copy-button"
        aria-label={copied ? "Copied" : label}
        title={copied ? "Copied" : label}
        onClick={onClick}
      >
        {copied ? <CheckIcon /> : <CopyIcon />}
      </button>
      {/* Screen readers don't always announce a label change, so say it here too. */}
      <span role="status" className="visually-hidden">
        {copied ? "Copied to clipboard" : ""}
      </span>
    </>
  );
}
