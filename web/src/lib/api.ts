/**
 * Typed API client for the Smart Panchayat FastAPI backend.
 *
 * The backend runs on a free tier that sleeps when idle. Requests use a long
 * timeout and retry transient failures, so the first request after a cold
 * start can take up to about one minute.
 */

const RAW_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() || "";
// Production builds must supply an absolute API URL. The dev server uses the
// Vite proxy, so an empty value is valid only outside production.
export const API_BASE_CONFIGURED = RAW_BASE.length > 0;
export const API_BASE = (RAW_BASE || "/api/v1").replace(/\/+$/, "");
export const TOKEN_KEY = "smart_panchayat_token";

export class ApiError extends Error {
  status: number;
  details?: unknown;

  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.details = details;
  }
}

function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function messageFromBody(body: unknown, fallback: string): string {
  if (typeof body === "string" && body.trim()) return body;
  if (body && typeof body === "object") {
    const record = body as Record<string, unknown>;
    if (typeof record.detail === "string" && record.detail.trim()) return record.detail;
    if (typeof record.error === "string" && record.error.trim()) return record.error;
    if (Array.isArray(record.details)) {
      const first = record.details[0] as Record<string, unknown> | undefined;
      if (first && typeof first.msg === "string") return first.msg;
    }
  }
  return fallback;
}

async function request<T>(
  path: string,
  init: RequestInit = {},
  options: { retry?: boolean; auth?: boolean } = {},
): Promise<T> {
  const { retry = true, auth = true } = options;
  const method = (init.method || "GET").toUpperCase();

  if (import.meta.env.PROD && !API_BASE_CONFIGURED) {
    throw new ApiError(
      0,
      "This deployment is missing VITE_API_BASE_URL. Set it at build time and redeploy.",
    );
  }
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (init.body) headers.set("Content-Type", "application/json");
  if (auth) {
    const token = getToken();
    if (token) headers.set("Authorization", `Bearer ${token}`);
  }

  // Only GET requests are retried. Repeating a POST or PATCH after a proxy
  // error could create a duplicate grievance or timeline entry.
  const attempts = retry && method === "GET" ? 3 : 1;
  let lastNetworkError: unknown = null;

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const response = await fetch(`${API_BASE}${path}`, {
        ...init,
        method,
        headers,
        signal: AbortSignal.timeout(75_000),
      });

      if (!response.ok) {
        let body: unknown = null;
        try {
          body = await response.json();
        } catch {
          body = await response.text().catch(() => null);
        }
        const transient = [502, 503, 504].includes(response.status);
        if (transient && retry && attempt < attempts - 1) {
          await sleep(1500 * 2 ** attempt);
          continue;
        }
        if (response.status === 401 && auth) {
          localStorage.removeItem(TOKEN_KEY);
        }
        throw new ApiError(
          response.status,
          messageFromBody(body, `Request failed (${response.status}).`),
          body,
        );
      }

      if (response.status === 204) return undefined as T;
      const text = await response.text();
      return (text ? JSON.parse(text) : null) as T;
    } catch (error) {
      if (error instanceof ApiError) throw error;
      lastNetworkError = error;
      if (attempt < attempts - 1) {
        await sleep(1500 * 2 ** attempt);
        continue;
      }
    }
  }

  throw new ApiError(
    0,
    "The Panchayat service could not be reached. It may be starting up — please try again in a moment.",
    lastNetworkError,
  );
}

export const api = {
  get: <T>(path: string, options?: { retry?: boolean; auth?: boolean }) =>
    request<T>(path, { method: "GET" }, options),
  post: <T>(path: string, body?: unknown, options?: { retry?: boolean; auth?: boolean }) =>
    request<T>(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) }, options),
  patch: <T>(path: string, body?: unknown, options?: { retry?: boolean; auth?: boolean }) =>
    request<T>(path, { method: "PATCH", body: body === undefined ? undefined : JSON.stringify(body) }, options),
  del: <T>(path: string, options?: { retry?: boolean; auth?: boolean }) =>
    request<T>(path, { method: "DELETE" }, options),
};

export function buildQuery(params: Record<string, string | number | undefined | null>): string {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") search.set(key, String(value));
  });
  const query = search.toString();
  return query ? `?${query}` : "";
}
