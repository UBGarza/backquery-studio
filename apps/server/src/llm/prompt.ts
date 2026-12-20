import type { QaInput } from "@backquery/shared";
import { LlmError } from "./errors";

export type ChatMessage = { role: "system" | "user"; content: string };

const SYSTEM_PROMPT = [
  "You write evaluation questions for a question-answering dataset.",
  "You are given an artist, a topic, and a passage.",
  "Write one natural, well-formed question that someone interested in this artist and topic might ask,",
  "and that the passage answers. The question must be answerable from the passage alone.",
  "Ask about exactly one fact: pick the most important or distinctive fact in the passage.",
  'Never combine two questions, for example with "and" or a second question mark.',
  "Write the question in the same language as the passage, even if the artist or topic is in another language.",
  'Do not refer to "the passage" or "the text".',
  "Output only the question, on one line, with no quotes and no label.",
].join(" ");

/** One or more bracketed parts at the very end, like " (cantante)" or " (band) (UK)". */
const TRAILING_PARENTHETICALS = /(\s*\([^()]*\))+\s*$/;

/**
 * The artist as the model sees it: without a trailing parenthetical such as "(cantante)", the label
 * Wikipedia adds to tell people with the same name apart, so the model doesn't copy it into the question.
 * Only the end is trimmed: brackets elsewhere ("(hed) p.e.") are part of the name. If nothing would be
 * left, the name is sent as entered. What's saved and exported is never changed.
 */
export function artistForModel(artist: string): string {
  const stripped = artist.replace(TRAILING_PARENTHETICALS, "").trim();
  return stripped === "" ? artist.trim() : stripped;
}

export function buildMessages(input: QaInput): ChatMessage[] {
  return [
    { role: "system", content: SYSTEM_PROMPT },
    {
      role: "user",
      content: `Artist: ${artistForModel(input.artist)}\nTopic: ${input.topic}\nPassage:\n${input.passage}`,
    },
  ];
}

const LABEL = /^(question|q)\s*:\s*/i;
const EDGE_QUOTES = /^["“”]+|["“”]+$/g;
// Single quotes only when they wrap the whole line: a lone one is usually an apostrophe or a quoted title.
const WRAPPING_SINGLE_QUOTES = /^(?:'(.*)'|‘(.*)’)$/;

/** Normalize model output to one clean question: first non-empty line, no label, no surrounding quotes. */
export function cleanQuery(raw: string): string {
  // Strip the label from every line first, so "Question:" alone on a line counts as empty.
  const firstLine = raw
    .split(/\r?\n/)
    .map((line) => line.trim().replace(LABEL, "").trim())
    .find((line) => line.length > 0);
  const unquoted = (firstLine ?? "").replace(EDGE_QUOTES, "").trim();
  const wrapped = WRAPPING_SINGLE_QUOTES.exec(unquoted);
  const cleaned = (wrapped === null ? unquoted : (wrapped[1] ?? wrapped[2] ?? "")).trim();
  if (cleaned.length === 0) {
    throw new LlmError("OpenAI returned an empty question. Try again.");
  }
  return cleaned;
}
