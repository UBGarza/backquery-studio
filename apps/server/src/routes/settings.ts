import { UpdateSettingsRequestSchema, type SettingsStatus } from "@backquery/shared";
import { Router } from "express";
import type { AppDeps } from "../app";
import { validate } from "../http/errors";
import type { StoredSettings } from "../repos/settings";

export function settingsRouter(deps: Pick<AppDeps, "settings" | "apiKeys" | "databaseName">): Router {
  const router = Router();

  // Build exactly what the browser may see. The keys themselves are never part of it, only whether each exists.
  const toStatus = (stored: StoredSettings): SettingsStatus => ({
    provider: stored.provider,
    model: stored.model,
    hasApiKey: { openai: deps.apiKeys.openai !== undefined, anthropic: deps.apiKeys.anthropic !== undefined },
    database: deps.databaseName,
  });

  router.get("/", async (_req, res) => {
    res.json(toStatus(await deps.settings.get()));
  });

  router.put("/", async (req, res) => {
    const patch = validate(UpdateSettingsRequestSchema, req.body);
    res.json(toStatus(await deps.settings.update(patch)));
  });

  return router;
}
