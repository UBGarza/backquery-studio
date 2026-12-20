import { existsSync } from "node:fs";
import { join } from "node:path";
import { REPO_ROOT, type Env } from "./env";

const LOCAL_HOSTS: readonly string[] = ["127.0.0.1", "localhost", "::1"];

/** Things the person starting the server should know about. Logged as warnings, so they reach the terminal too. */
export function startupWarnings(env: Pick<Env, "HOST" | "OPENAI_API_KEY" | "ANTHROPIC_API_KEY">): string[] {
  const warnings: string[] = [];
  if (!LOCAL_HOSTS.includes(env.HOST)) {
    warnings.push(
      `Note: listening on ${env.HOST}. Inside Docker that's expected (the port is published on 127.0.0.1 only); ` +
        `elsewhere it means other devices may reach this API. See README "Security".`,
    );
  }
  if (!env.OPENAI_API_KEY && !env.ANTHROPIC_API_KEY) {
    warnings.push("No API key set (OPENAI_API_KEY or ANTHROPIC_API_KEY): query generation will be unavailable.");
  }
  return warnings;
}

/** Settings used to live in apps/server/.env. If that file is still there, say where they go now. */
export function oldSettingsFileWarning(fileExists: (path: string) => boolean = existsSync): string | undefined {
  if (!fileExists(join(REPO_ROOT, "apps", "server", ".env"))) return undefined;
  return (
    "apps/server/.env is no longer read: all settings now live in .env in the project folder. " +
    "Copy your API keys into that file (cp .env.example .env), then delete apps/server/.env."
  );
}
