import { join } from "node:path";
import pino from "pino";

export type Logger = pino.Logger;

export const LOG_LEVELS = ["fatal", "error", "warn", "info", "debug", "trace", "silent"] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

export const LOG_FILE_NAME = "server.log";

function options(level: LogLevel): pino.LoggerOptions {
  return {
    level,
    // "level":"info" instead of "level":30, so the file is readable without tools.
    formatters: { level: (label) => ({ level: label }) },
    timestamp: pino.stdTimeFunctions.isoTime,
    base: null, // leave out pid and hostname
    // Defense in depth: even if code logs a key by mistake, it is replaced before it's written.
    redact: {
      paths: ["apiKey", "*.apiKey", "authorization", "*.authorization", "headers.authorization", "*.headers.authorization"],
      censor: "[redacted]",
    },
  };
}

/** A logger writing to any stream. Used by tests to capture output in memory. */
export function createLoggerToStream(stream: pino.DestinationStream, level: LogLevel): Logger {
  return pino(options(level), stream);
}

/**
 * The app's logger: JSON lines appended to `<dir>/server.log` (the folder is created if needed).
 * With `console: true`, warnings and errors are also printed to the terminal.
 */
export function createLogger(opts: { dir: string; level: LogLevel; console: boolean }): Logger {
  const file = pino.destination({ dest: join(opts.dir, LOG_FILE_NAME), mkdir: true, sync: true });
  if (!opts.console) return createLoggerToStream(file, opts.level);
  const streams = pino.multistream([
    { level: opts.level === "silent" ? "fatal" : opts.level, stream: file },
    { level: "warn", stream: process.stdout },
  ]);
  return createLoggerToStream(streams, opts.level);
}
