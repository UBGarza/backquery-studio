import type { RequestHandler } from "express";
import { HttpError } from "./errors";

/** Host names that always mean "this machine". */
export const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"] as const;

/** "LocalHost:3001" → "localhost", "[::1]:3001" → "[::1]". Null when there's no Host header. */
export function hostnameOf(hostHeader: string | undefined): string | null {
  if (!hostHeader) return null;
  const host = hostHeader.toLowerCase();
  if (host.startsWith("[")) {
    const end = host.indexOf("]");
    return end === -1 ? host : host.slice(0, end + 1);
  }
  return host.split(":")[0] ?? null;
}

/**
 * Reject requests addressed to any host name we don't expect.
 *
 * Why: listening on 127.0.0.1 stops other devices, but not a malicious website open in your own
 * browser. With "DNS rebinding", an attacker's domain is switched to point at 127.0.0.1, so the
 * browser treats calls to this API as same-origin. Those requests still carry the attacker's
 * domain in the Host header, so checking it blocks them. (Vite's `allowedHosts` does the same.)
 */
export function createHostCheck(extraAllowedHosts: readonly string[]): RequestHandler {
  const allowed = new Set<string>([...LOCAL_HOSTS, ...extraAllowedHosts]);
  return (req, _res, next) => {
    const hostname = hostnameOf(req.headers.host);
    if (hostname !== null && allowed.has(hostname)) {
      next();
      return;
    }
    next(
      new HttpError(
        403,
        `Requests to this host aren't allowed. To use another host name, add it to ALLOWED_HOSTS in .env.`,
      ),
    );
  };
}
