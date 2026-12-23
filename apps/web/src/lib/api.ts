/**
 * Client for the Caffino Grand API.
 *
 * Security model (see docs/AUTH.md):
 * - Authentication is a server-side session. The browser holds only the HttpOnly CG_SESSION cookie,
 *   which JavaScript cannot read. Nothing is stored in localStorage or sessionStorage.
 * - CSRF: for POST/PUT/PATCH/DELETE, the value of the readable XSRF-TOKEN cookie is sent in the
 *   X-XSRF-TOKEN header. If the cookie is missing, GET /api/v1/auth/csrf issues it first.
 * - Every response uses the envelope { success, data } or { success: false, error: { code, message } }.
 */

export type ApiFieldViolation = { field: string; message: string };

export type ApiErrorBody = { code: string; message: string; fields?: ApiFieldViolation[] };

export type ApiResponse<T> =
  | { success: true; data: T; timestamp: string }
  | { success: false; error: ApiErrorBody; timestamp: string };

/** Thrown by {@link api} for any unsuccessful response. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields: ApiFieldViolation[] = [],
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** Fired on window when the API reports SESSION_EXPIRED. The SessionExpiredNotice listens for it. */
export const SESSION_EXPIRED_EVENT = "cg:session-expired";

const CSRF_COOKIE = "XSRF-TOKEN";
const CSRF_HEADER = "X-XSRF-TOKEN";

/**
 * Base URL for API calls.
 * - On the server: API_INTERNAL_URL (e.g. http://api:8080 inside Docker).
 * - In the browser: NEXT_PUBLIC_API_BASE_URL (in production the same origin, routed by Nginx).
 */
export function apiBaseUrl(): string {
  if (typeof window === "undefined") {
    return process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8080";
  }
  return process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8080";
}

function readCookie(name: string): string | undefined {
  if (typeof document === "undefined") return undefined;
  const match = document.cookie.split("; ").find((c) => c.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : undefined;
}

async function ensureCsrfToken(): Promise<string | undefined> {
  let token = readCookie(CSRF_COOKIE);
  if (!token) {
    await fetch(`${apiBaseUrl()}/api/v1/auth/csrf`, { credentials: "include", headers: { Accept: "application/json" } });
    token = readCookie(CSRF_COOKIE);
  }
  return token;
}

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/**
 * Calls the API and returns `data`, or throws {@link ApiError}.
 * A CSRF failure is retried once with a fresh token (e.g. after the token rotated at login elsewhere).
 * `options.headers` adds request headers such as `Idempotency-Key` (allowed by the API CORS policy).
 */
export async function api<T>(method: Method, path: string, body?: unknown, options: { retried?: boolean; headers?: Record<string, string> } = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json", ...options.headers };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (method !== "GET") {
    const token = await ensureCsrfToken();
    if (token) headers[CSRF_HEADER] = token;
  }

  let res: Response;
  try {
    res = await fetch(`${apiBaseUrl()}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: "include",
      cache: "no-store",
    });
  } catch {
    throw new ApiError(0, "NETWORK_ERROR", "We could not reach Caffino Grand. Check your connection and try again.");
  }

  if (res.status === 204) return undefined as T;

  let json: ApiResponse<T> | undefined;
  if ((res.headers.get("content-type") ?? "").includes("application/json")) {
    json = (await res.json()) as ApiResponse<T>;
  }
  if (json?.success) return json.data;

  const error = json && !json.success ? json.error : undefined;
  const code = error?.code ?? `HTTP_${res.status}`;

  if (code === "CSRF_INVALID" && !options.retried && typeof document !== "undefined") {
    document.cookie = `${CSRF_COOKIE}=; Max-Age=0; path=/`;
    return api<T>(method, path, body, { ...options, retried: true });
  }
  if (code === "SESSION_EXPIRED" && typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT));
  }
  const retryAfter = Number(res.headers.get("Retry-After")) || undefined;
  throw new ApiError(res.status, code, error?.message ?? "Something went wrong. Please try again.", error?.fields ?? [], retryAfter);
}

/** Server-side fetch that returns the envelope without throwing (used by the setup status page). */
export async function apiFetch<T>(path: string, init?: RequestInit): Promise<ApiResponse<T>> {
  const res = await fetch(`${apiBaseUrl()}${path}`, {
    ...init,
    headers: { Accept: "application/json", ...init?.headers },
  });
  const contentType = res.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) {
    return {
      success: false,
      error: { code: `HTTP_${res.status}`, message: "Unexpected response from the server." },
      timestamp: new Date().toISOString(),
    };
  }
  return (await res.json()) as ApiResponse<T>;
}
