import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createLogger, LOG_FILE_NAME } from "./logger";

const dirs: string[] = [];
function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "backquery-log-"));
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function readLines(dir: string): Array<Record<string, unknown>> {
  return readFileSync(join(dir, LOG_FILE_NAME), "utf8")
    .trim()
    .split("\n")
    .map((line): Record<string, unknown> => JSON.parse(line));
}

describe("createLogger", () => {
  it("writes one JSON line per entry, with a readable level and a timestamp", () => {
    const dir = tempDir();
    createLogger({ dir, level: "info", console: false }).info({ event: "test.event", n: 1 }, "hello");
    const [line] = readLines(dir);
    expect(line).toMatchObject({ level: "info", event: "test.event", n: 1, msg: "hello" });
    expect(typeof line?.time).toBe("string");
  });

  it("creates the log folder if it does not exist", () => {
    const dir = join(tempDir(), "nested", "logs");
    createLogger({ dir, level: "info", console: false }).info("created");
    expect(readLines(dir)).toHaveLength(1);
  });

  it("skips entries below the configured level", () => {
    const dir = tempDir();
    const logger = createLogger({ dir, level: "warn", console: false });
    logger.info("dropped");
    logger.warn("kept");
    expect(readLines(dir).map((l) => l.msg)).toEqual(["kept"]);
  });

  it("redacts API keys and authorization headers even if someone logs them by mistake", () => {
    const dir = tempDir();
    createLogger({ dir, level: "info", console: false }).info(
      { apiKey: "sk-SECRET", opts: { apiKey: "sk-SECRET" }, headers: { authorization: "Bearer sk-SECRET" } },
      "oops",
    );
    expect(readFileSync(join(dir, LOG_FILE_NAME), "utf8")).not.toContain("sk-SECRET");
  });
});
