import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { LOG_LEVELS } from "./logging/logger";

/** The repository root (three levels up from apps/server/src). */
export const REPO_ROOT = resolve(fileURLToPath(new URL("../../../", import.meta.url)));

/** The one settings file: <repo>/.env (git-ignored), made by copying .env.example. docker-compose.yml reads it too. */
export const ENV_FILE = join(REPO_ROOT, ".env");

/** Logs go to <repo>/logs unless LOG_DIR says otherwise. The folder is git-ignored. */
export const DEFAULT_LOG_DIR = join(REPO_ROOT, "logs");

/** An optional secret: trimmed, and empty counts as unset. */
function optionalSecret() {
  return z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v : undefined));
}

/** A text setting where empty (or only spaces) counts as unset, so a blank line in .env means "use the default". */
function optionalText() {
  return z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v : undefined));
}

/**
 * A database or user name: lower case, so it means the same thing in a URL, in psql, and in SQL (PostgreSQL
 * lower-cases unquoted names). At most 58 characters, leaving room for the test database's "_test" (limit 63).
 */
const postgresName = z.string().regex(
  /^[a-z_][a-z0-9_]{0,57}$/,
  "use lower-case letters, digits and _ (start with a letter or _), at most 58 characters",
);

const DatabaseFields = z.object({
  DB_NAME: postgresName,
  DB_USER: postgresName.refine((name) => name !== "postgres", "choose a non-admin user"),
  DB_PASSWORD: z.string().refine((value) => value.trim().length > 0, "password is required"),
  DB_HOST: z.string().regex(/^(?:[a-zA-Z0-9._-]+|\[[0-9a-fA-F:]+\])$/, "invalid database host"),
  DB_PORT: z.coerce.number().int().min(1).max(65535),
});

const connectionUrl = z.string().refine((value) => {
  try {
    const target = new URL(value);
    return ["postgres:", "postgresql:"].includes(target.protocol) &&
      !!target.hostname && /^\/[^/]+$/.test(target.pathname) &&
      !target.searchParams.has("database") && !target.searchParams.has("dbname");
  } catch {
    return false;
  }
}, "expected a PostgreSQL URL with an explicit database name");

/** postgres://USER:PASSWORD@HOST:PORT/NAME, with the user and password percent-encoded so any character works. */
function postgresUrl(db: { DB_USER: string; DB_PASSWORD: string; DB_HOST: string; DB_PORT: number }, name: string): string {
  return `postgres://${encodeURIComponent(db.DB_USER)}:${encodeURIComponent(db.DB_PASSWORD)}@${db.DB_HOST}:${db.DB_PORT}/${name}`;
}

const EnvSchema = z.object({
  DATABASE_URL: optionalText().pipe(connectionUrl.optional()),
  TEST_DATABASE_URL: optionalText(),
  TEST_DB_NAME: optionalText(),
  PORT: z.coerce.number().int().positive().default(3001),
  // Which network interface to listen on. The default, 127.0.0.1, means "this machine only".
  // Set 0.0.0.0 to accept connections from other devices (e.g. inside a container); see README "Security".
  HOST: z.string().trim().min(1).default("127.0.0.1"),
  // Extra host names the API answers to, besides localhost, 127.0.0.1 and [::1]. Comma-separated.
  ALLOWED_HOSTS: z
    .string()
    .optional()
    .transform((v) =>
      (v ?? "")
        .split(",")
        .map((h) => h.trim().toLowerCase())
        .filter((h) => h !== ""),
    ),
  // Optional: the server starts without keys; generating with a provider that has none returns a clear 400.
  // An empty or whitespace-only value counts as unset.
  OPENAI_API_KEY: optionalSecret(),
  ANTHROPIC_API_KEY: optionalSecret(),
  // A relative LOG_DIR is resolved against the repo root, so it means the same thing wherever the server starts.
  LOG_DIR: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? resolve(REPO_ROOT, v) : DEFAULT_LOG_DIR)),
  LOG_LEVEL: z.enum(LOG_LEVELS).default("info"),
  // Production mode: serve the built web app (`vite build` output) from this folder. Unset in development,
  // where Vite serves the page. A relative path is resolved against the repo root.
  STATIC_DIR: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? resolve(REPO_ROOT, v) : undefined)),
  // Apply database migrations when the server starts (the Docker image sets this). "true"/"false", "1"/"0", etc.
  MIGRATE_ON_START: z.stringbool().default(false),
});
export type Env = Omit<z.infer<typeof EnvSchema>, "DATABASE_URL"> & { DATABASE_URL: string };

/**
 * The database name in a connection URL, for display.
 * Only the name: the user and password in the URL never leave this function.
 */
export function databaseNameOf(url: string): string {
  try {
    const name = decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
    return name === "" ? "unknown" : name;
  } catch {
    return "unknown";
  }
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const env = validate(EnvSchema, source);
  if (env.DATABASE_URL) return { ...env, DATABASE_URL: env.DATABASE_URL };

  const fields = validate(DatabaseFields, source);
  return { ...env, DATABASE_URL: postgresUrl(fields, fields.DB_NAME) };
}

function validate<T>(schema: z.ZodType<T>, source: NodeJS.ProcessEnv): T {
  const result = schema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid settings (check .env in the project folder): ${problems}`);
  }
  return result.data;
}
