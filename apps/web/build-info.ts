import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * The version and commit shown in Settings › About, baked into the web build.
 * Used by vite.config.ts (dev server and build) and vitest.config.ts (tests), so all three agree.
 */

const repoRoot = fileURLToPath(new URL("../../", import.meta.url));

/** The app's version: the "version" in the root package.json, the one place to change it. */
function appVersion(): string {
  const parsed: unknown = JSON.parse(readFileSync(`${repoRoot}package.json`, "utf8"));
  const version = typeof parsed === "object" && parsed !== null && "version" in parsed ? parsed.version : undefined;
  if (typeof version !== "string") throw new Error('The root package.json needs a "version", such as "1.0.0".');
  return version;
}

/**
 * The short git commit. The Docker build has no .git folder, so it gets the commit as APP_COMMIT from
 * `npm run app:up`. Empty when neither is available (for example, a plain `docker compose` build).
 */
function appCommit(): string {
  const given = process.env.APP_COMMIT?.trim();
  if (given) return given;
  try {
    return execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: repoRoot, stdio: ["ignore", "pipe", "ignore"] })
      .toString()
      .trim();
  } catch {
    return "";
  }
}

/** Vite's `define`: these names in the web code are replaced by the values at build time. */
export function buildInfoDefine(): Record<string, string> {
  return {
    __APP_VERSION__: JSON.stringify(appVersion()),
    __APP_COMMIT__: JSON.stringify(appCommit()),
  };
}
