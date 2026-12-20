import { join } from "node:path";
import { config as loadDotenv } from "dotenv";
import { createApp } from "./app";
import { createDb } from "./db/client";
import { migrateToLatest } from "./db/migrate";
import { databaseNameOf, ENV_FILE, loadEnv } from "./env";
import { createGenerator } from "./llm/generator";
import { createLogger, LOG_FILE_NAME } from "./logging/logger";
import { createBatchesRepo } from "./repos/batches";
import { createItemsRepo } from "./repos/items";
import { createSettingsRepo } from "./repos/settings";
import { oldSettingsFileWarning, startupWarnings } from "./startup";

// The one settings file. Values already in the environment win (Docker passes them that way); a missing
// file is fine (when the environment supplies all required settings).
loadDotenv({ path: ENV_FILE, quiet: true });
const env = loadEnv();
const logger = createLogger({ dir: env.LOG_DIR, level: env.LOG_LEVEL, console: true });
const { db } = createDb(env.DATABASE_URL);

if (env.MIGRATE_ON_START) {
  await migrateToLatest(db);
  logger.info({ event: "db.migrated" }, "Database migrations applied");
}

const app = createApp({
  items: createItemsRepo(db),
  settings: createSettingsRepo(db),
  batches: createBatchesRepo(db),
  generator: createGenerator({ logger }),
  apiKeys: { openai: env.OPENAI_API_KEY, anthropic: env.ANTHROPIC_API_KEY },
  logger,
  allowedHosts: env.ALLOWED_HOSTS,
  databaseName: databaseNameOf(env.DATABASE_URL),
  staticDir: env.STATIC_DIR,
});

// Listen on HOST only (default 127.0.0.1: this machine). Without a host, Node listens on every interface.
app.listen(env.PORT, env.HOST, () => {
  logger.info(
    { event: "server.start", host: env.HOST, port: env.PORT, hasApiKey: { openai: env.OPENAI_API_KEY !== undefined, anthropic: env.ANTHROPIC_API_KEY !== undefined } },
    "Server started",
  );
  // The startup banner is the one place server code prints directly: it's for the person who ran the
  // command, not a log entry (the "server.start" entry above records the same facts in the log).
  console.log(`Backquery Studio API on http://${env.HOST}:${env.PORT}`);
  console.log(`Logging (${env.LOG_LEVEL}) to ${join(env.LOG_DIR, LOG_FILE_NAME)}`);
  // Warnings go through the logger: into the log file, and to the terminal (warn and above).
  const oldFile = oldSettingsFileWarning();
  for (const message of oldFile ? [oldFile, ...startupWarnings(env)] : startupWarnings(env)) {
    logger.warn({ event: "server.start_warning" }, message);
  }
});
