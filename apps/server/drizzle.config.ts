import { config as loadDotenv } from "dotenv";
import { defineConfig } from "drizzle-kit";
import { ENV_FILE, loadEnv } from "./src/env";
import { oldSettingsFileWarning } from "./src/startup";

// drizzle-kit loads a .env from the folder it runs in (apps/server) by itself, before this file. An old
// apps/server/.env would quietly replace the settings below, so stop with an explanation instead.
const oldFile = oldSettingsFileWarning();
if (oldFile) throw new Error(oldFile);

// The one settings file, at the repo root.
loadDotenv({ path: ENV_FILE, quiet: true });

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dbCredentials: { url: loadEnv().DATABASE_URL },
});
