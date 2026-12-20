import { API_KEY_VARS, GenerateRequestSchema, type GenerateResponse, type Provider } from "@backquery/shared";
import { Router } from "express";
import type { AppDeps } from "../app";
import { HttpError, validate } from "../http/errors";
import { LlmError } from "../llm/errors";

export const noKeyMessage = (provider: Provider) =>
  `Set ${API_KEY_VARS[provider]} in .env and restart the server.`;

export function generateRouter(deps: Pick<AppDeps, "generator" | "settings" | "apiKeys">): Router {
  const router = Router();

  router.post("/", async (req, res) => {
    const input = validate(GenerateRequestSchema, req.body);
    // Which key is needed depends on the provider chosen in Settings.
    const { provider, model } = await deps.settings.get();
    const apiKey = deps.apiKeys[provider];
    if (apiKey === undefined) throw new HttpError(400, noKeyMessage(provider));

    try {
      const body: GenerateResponse = await deps.generator.generate(input, { provider, apiKey, model });
      res.json(body);
    } catch (err: unknown) {
      if (err instanceof LlmError) throw new HttpError(502, err.message);
      throw err;
    }
  });

  return router;
}
