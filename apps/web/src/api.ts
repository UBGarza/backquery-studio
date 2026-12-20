import {
  ApiErrorSchema,
  BatchDetailSchema,
  BatchSummarySchema,
  GenerateResponseSchema,
  QaItemSchema,
  SettingsStatusSchema,
  type BatchDetail,
  type BatchSummary,
  type CreateBatchRequest,
  type GenerateRequest,
  type GenerateResponse,
  type QaItem,
  type SaveItemRequest,
  type SettingsStatus,
  type UpdateSettingsRequest,
} from "@backquery/shared";
import { z } from "zod";

/** Anything that went wrong talking to our server. `message` is always safe to show the user. */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/**
 * The one place the browser talks to the server.
 * `fetch` gives back untyped JSON, so every response is checked against a shared schema
 * before the rest of the app sees it. Same schemas as the server: the two can't drift apart.
 */
async function request<T>(path: string, schema: z.ZodType<T>, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, init);
  } catch {
    throw new ApiError(0, "Could not reach the server. Is it running? (npm run dev)");
  }

  const body: unknown = await response.json().catch(() => undefined);

  if (!response.ok) {
    const parsed = ApiErrorSchema.safeParse(body);
    if (parsed.success) throw new ApiError(response.status, parsed.data.error);
    // No JSON error body: typically the Vite proxy answering because the API server isn't running.
    throw new ApiError(
      response.status,
      `The server returned HTTP ${response.status}. Is the API server not running? (npm run dev)`,
    );
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new ApiError(response.status, "The server sent an unexpected response.");
  }
  return parsed.data;
}

function jsonInit(method: "POST" | "PUT", body: unknown): RequestInit {
  return { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
}

export function getSettings(): Promise<SettingsStatus> {
  return request("/api/settings", SettingsStatusSchema);
}

export function updateSettings(req: UpdateSettingsRequest): Promise<SettingsStatus> {
  return request("/api/settings", SettingsStatusSchema, jsonInit("PUT", req));
}

/** The generated question, plus what OpenAI reported about the call (model, tokens, time). */
export function generateQuery(req: GenerateRequest): Promise<GenerateResponse> {
  return request("/api/generate", GenerateResponseSchema, jsonInit("POST", req));
}

export function saveItem(req: SaveItemRequest): Promise<QaItem> {
  return request("/api/items", QaItemSchema, jsonInit("POST", req));
}

export function listItems(): Promise<QaItem[]> {
  return request("/api/items", z.array(QaItemSchema));
}

// ---- Batches ----

export function listBatches(): Promise<BatchSummary[]> {
  return request("/api/batches", z.array(BatchSummarySchema));
}

/** Upload a batch. A name that's already used fails with a 409 ApiError whose message says so. */
export function createBatch(req: CreateBatchRequest): Promise<BatchSummary> {
  return request("/api/batches", BatchSummarySchema, jsonInit("POST", req));
}

export function getBatch(id: number): Promise<BatchDetail> {
  return request(`/api/batches/${id}`, BatchDetailSchema);
}

/** Delete a batch. The records saved from it stay in the collection. */
export async function deleteBatch(id: number): Promise<void> {
  // 204 No Content: there's no body, which reads as undefined.
  await request(`/api/batches/${id}`, z.undefined(), { method: "DELETE" });
}

/** Save the record for one row of a batch: added the first time, updated after that. */
export function saveBatchRow(id: number, position: number, req: SaveItemRequest): Promise<QaItem> {
  return request(`/api/batches/${id}/rows/${position}/item`, QaItemSchema, jsonInit("PUT", req));
}

/** Where the batch's CSV or JSON Lines file downloads from. The server names the file after the batch. */
export function batchExportUrl(id: number, format: "csv" | "jsonl" = "csv"): string {
  return `/api/batches/${id}/export.${format}`;
}
