import { Writable } from "node:stream";
import { createLoggerToStream, type Logger, type LogLevel } from "../src/logging/logger";

/** A real logger (same config as production) that writes to memory, so tests can read what was logged. */
export function createMemoryLogger(level: LogLevel = "debug") {
  const chunks: string[] = [];
  const stream = new Writable({
    write(chunk: Buffer, _encoding, done) {
      chunks.push(chunk.toString());
      done();
    },
  });
  const logger: Logger = createLoggerToStream(stream, level);
  const raw = (): string => chunks.join("");
  /** Every entry logged so far, parsed. Call it after the code under test has run. */
  const entries = (): Array<Record<string, unknown>> =>
    raw()
      .split("\n")
      .filter((line) => line.length > 0)
      .map((line): Record<string, unknown> => JSON.parse(line));
  return { logger, raw, entries };
}
