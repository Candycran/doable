import { canonical, check } from "../domain/contracts";
export type Credentials = { protocol_version: 1; owner_id: string; device_id: string; device_secret: string; };
export class TransportError extends Error {
  constructor(readonly status: number, readonly retryAfter: number, readonly code: string) { super(code); this.name = "TransportError"; }
}
/** Same-origin HTTPS in production; HTTP only for loopback development. No token persistence. */
export class SyncTransport {
  constructor(private readonly csrf: () => Promise<string>) { }
  async request<T>(path: string, credentials: Credentials | null, body: unknown | undefined, signal: AbortSignal): Promise<T> {
    check(location.protocol === "https:" || ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname), "HTTPS_REQUIRED");
    check(path.startsWith("/api/v1/sync/") && !path.includes(".."), "INVALID_SYNC_PATH");
    const headers: Record<string, string> = {};
    if (credentials) { headers["X-Doable-Device"] = credentials.device_id; headers["X-Doable-Device-Secret"] = credentials.device_secret; }
    let encoded: string | undefined;
    if (body !== undefined) {
      encoded = canonical(body); check(new TextEncoder().encode(encoded).length <= 16384, "REQUEST_TOO_LARGE");
      headers["Content-Type"] = "application/json"; headers["X-CSRF-Token"] = await this.csrf();
    }
    signal.throwIfAborted();
    const response = await fetch(path, { method: body === undefined ? "GET" : "POST", headers, body: encoded, credentials: "same-origin", cache: "no-store", redirect: "error", signal });
    let payload: unknown;
    try { payload = await boundedJson(response, response.ok ? 256 * 1024 : 4096); }
    catch (error) { if (response.ok) throw error; }
    if (!response.ok) {
      const value = response.headers.get("Retry-After"), seconds = value && /^\d+$/.test(value) ? Number(value) : value ? Math.ceil((Date.parse(value) - Date.now()) / 1000) : 0;
      // Never propagate response text that might contain submitted private values.
      const detail = (payload as { detail?: unknown; } | undefined)?.detail;
      const safe = ["RESNAPSHOT_REQUIRED", "SNAPSHOT_EXPIRED", "BOOTSTRAP_SESSION_LIMIT", "INVALID_OR_EXPIRED_SYNC_TOKEN", "OPERATION_ADOPTION_REQUIRED", "RESTORED_OPERATION_ADOPTION_REQUIRED", "DEVICE_SESSION_BINDING_REQUIRED"];
      const code = typeof detail === "string" && safe.includes(detail) ? detail : response.status === 401 ? "AUTHENTICATION_REQUIRED" : response.status === 403 ? "DEVICE_AUTHORISATION_REQUIRED" : "SYNC_REQUEST_FAILED";
      throw new TransportError(response.status, Number.isFinite(seconds) ? Math.max(0, Math.min(seconds, 86400)) : 0, code);
    }
    return payload as T;
  }
}
async function boundedJson(response: Response, limit: number) {
  const reader = response.body?.getReader(); check(reader, "EMPTY_SYNC_RESPONSE");
  const chunks: Uint8Array[] = []; let size = 0;
  try {
    for (; ;) { const part = await reader.read(); if (part.done) break; size += part.value.length; check(size <= limit, "RESPONSE_TOO_LARGE"); chunks.push(part.value); }
  } catch (error) { await reader.cancel(); throw error; }
  const all = new Uint8Array(size); let offset = 0;
  for (const chunk of chunks) { all.set(chunk, offset); offset += chunk.length; }
  try { return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(all)) as unknown; }
  finally { all.fill(0); chunks.forEach(c => c.fill(0)); }
}

export async function sessionCsrf() {
  const response = await fetch("/api/v1/auth/session", { credentials: "same-origin", cache: "no-store", redirect: "error" });
  if (!response.ok) throw new TransportError(response.status, 0, "AUTHENTICATION_REQUIRED");
  const session = await boundedJson(response, 4096) as { csrf_token: string; };
  check(typeof session.csrf_token === "string" && /^[0-9a-f]{64}$/.test(session.csrf_token), "INVALID_SESSION_RESPONSE");
  return session.csrf_token;
}
