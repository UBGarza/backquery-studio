import type { ErrorRequestHandler, RequestHandler } from "express";
import type { z } from "zod";
import type { Logger } from "../logging/logger";

/** An error that already knows which HTTP status it should become. */
export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

/**
 * Check untrusted data against a schema. Returns clean, typed data or throws a 400.
 * The input is `unknown` on purpose: nothing about it is trusted until the schema says so.
 */
export function validate<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    const message = result.error.issues
      .map((issue) => (issue.path.length > 0 ? `${issue.path.join(".")}: ${issue.message}` : issue.message))
      .join("; ");
    throw new HttpError(400, message);
  }
  return result.data;
}

/** Express's JSON parser throws errors shaped like this when a body isn't valid JSON. */
function isJsonParseError(err: unknown): boolean {
  return errorTypeIs(err, "entity.parse.failed");
}

/** ...and like this when a body is bigger than the parser's limit (100 kB by default). */
function isBodyTooLarge(err: unknown): boolean {
  return errorTypeIs(err, "entity.too.large");
}

function errorTypeIs(err: unknown, type: string): boolean {
  return typeof err === "object" && err !== null && "type" in err && err.type === type;
}

/** Any /api route that doesn't exist. */
export const notFound: RequestHandler = () => {
  throw new HttpError(404, "Not found");
};

/** The single place errors become HTTP responses. Every error body is `{ error: string }`. */
export const createErrorHandler = (logger: Logger): ErrorRequestHandler => (err: unknown, req, res, _next) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  if (isJsonParseError(err)) {
    res.status(400).json({ error: "Request body is not valid JSON" });
    return;
  }
  if (isBodyTooLarge(err)) {
    res.status(413).json({ error: "Request body is too large" });
    return;
  }
  // Unexpected: log it for the developer (never the request body), tell the client nothing specific.
  logger.error(
    {
      event: "http.unhandled_error",
      method: req.method,
      path: req.originalUrl,
      error: err instanceof Error ? err.message : String(err),
      stack: err instanceof Error ? err.stack : undefined,
    },
    "Unhandled error",
  );
  res.status(500).json({ error: "Internal server error" });
};
