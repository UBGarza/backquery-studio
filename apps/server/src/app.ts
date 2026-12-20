import type { Provider } from "@backquery/shared";
import express from "express";
import { createErrorHandler, notFound } from "./http/errors";
import { createHostCheck } from "./http/host-check";
import type { QueryGenerator } from "./llm/generator";
import type { Logger } from "./logging/logger";
import type { BatchesRepo } from "./repos/batches";
import type { ItemsRepo } from "./repos/items";
import type { SettingsRepo } from "./repos/settings";
import { BATCH_BODY_LIMIT, batchesRouter } from "./routes/batches";
import { generateRouter } from "./routes/generate";
import { itemsCsvHandler, itemsJsonlHandler, itemsRouter } from "./routes/items";
import { settingsRouter } from "./routes/settings";

/** One key per provider; undefined when its environment variable isn't set. */
export type ApiKeys = Readonly<Record<Provider, string | undefined>>;

/** Everything the app needs from the outside world. Tests pass fakes; index.ts passes the real things. */
export type AppDeps = {
  items: ItemsRepo;
  settings: SettingsRepo;
  batches: BatchesRepo;
  generator: QueryGenerator;
  /** Each provider's key, from OPENAI_API_KEY and ANTHROPIC_API_KEY. Never sent to the browser. */
  apiKeys: ApiKeys;
  logger: Logger;
  /** Host names allowed besides localhost, 127.0.0.1 and [::1] (from ALLOWED_HOSTS). */
  allowedHosts: readonly string[];
  /** The database name, shown in Settings so it's clear which collection is open. */
  databaseName: string;
  /** Production mode: serve the built web app from this folder. Leave out in development (Vite serves it). */
  staticDir?: string | undefined;
};

export function createApp(deps: AppDeps): express.Express {
  const app = express();
  // First, before any parsing or work: requests for an unexpected host name are refused outright.
  app.use(createHostCheck(deps.allowedHosts));
  // An uploaded batch gets a bigger limit. Registered first: a body already parsed here is skipped by the next parser.
  app.post("/api/batches", express.json({ limit: BATCH_BODY_LIMIT }));
  app.use(express.json({ limit: "100kb" }));

  app.use("/api/settings", settingsRouter(deps));
  // Registered before the /api/items router: "/api/items.csv" is its own path, not a sub-path of /api/items.
  app.get("/api/items.csv", itemsCsvHandler(deps));
  app.get("/api/items.jsonl", itemsJsonlHandler(deps));
  app.use("/api/items", itemsRouter(deps));
  app.use("/api/batches", batchesRouter(deps));
  app.use("/api/generate", generateRouter(deps));
  app.use("/api", notFound);

  // After the API routes, so /api/... is never answered with a file. The Host check above still applies.
  if (deps.staticDir !== undefined) app.use(express.static(deps.staticDir));

  app.use(createErrorHandler(deps.logger));
  return app;
}
