import { ApiError } from "./api";

/** A message that is safe and useful to show, whatever was thrown. */
export function messageFor(err: unknown): string {
  return err instanceof ApiError ? err.message : "Something went wrong. Please try again.";
}
