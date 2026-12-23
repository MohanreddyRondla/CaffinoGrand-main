import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, ApiError, SESSION_EXPIRED_EVENT } from "./api";
import { formatIndianPhone, formatInr } from "./format";
import { safeNext } from "./auth";

type Call = { url: string; init: RequestInit };

function json(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
}

let calls: Call[];
let responses: Array<(call: Call) => Response>;

beforeEach(() => {
  calls = [];
  responses = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const call = { url, init };
    calls.push(call);
    const next = responses.shift();
    if (!next) throw new Error("unexpected fetch " + url);
    return next(call);
  }));
});

afterEach(() => vi.unstubAllGlobals());

const header = (c: Call, name: string) => (c.init.headers as Record<string, string>)[name];

describe("api client", () => {
  it("returns data, sends credentials and never adds a CSRF header to GET", async () => {
    responses.push(() => json(200, { success: true, data: { ok: 1 }, timestamp: "t" }));
    await expect(api("GET", "/api/v1/auth/customer/me")).resolves.toEqual({ ok: 1 });
    expect(calls[0].init.credentials).toBe("include");
    expect(header(calls[0], "X-XSRF-TOKEN")).toBeUndefined();
  });

  it("CSRF: fetches the token cookie first when missing, then sends it in X-XSRF-TOKEN", async () => {
    responses.push(() => {
      document.cookie = "XSRF-TOKEN=token-123; path=/";
      return json(200, { success: true, data: { cookieName: "XSRF-TOKEN" }, timestamp: "t" });
    });
    responses.push(() => json(200, { success: true, data: null, timestamp: "t" }));
    await api("POST", "/api/v1/auth/customer/logout");
    expect(calls[0].url).toContain("/api/v1/auth/csrf");
    expect(calls[1].init.method).toBe("POST");
    expect(header(calls[1], "X-XSRF-TOKEN")).toBe("token-123");
  });

  it("CSRF: retries once with a fresh token after CSRF_INVALID", async () => {
    document.cookie = "XSRF-TOKEN=stale; path=/";
    responses.push(() => json(403, { success: false, error: { code: "CSRF_INVALID", message: "x" }, timestamp: "t" }));
    responses.push(() => {
      document.cookie = "XSRF-TOKEN=fresh; path=/";
      return json(200, { success: true, data: {}, timestamp: "t" });
    });
    responses.push(() => json(200, { success: true, data: "done", timestamp: "t" }));
    await expect(api("POST", "/api/v1/x", {})).resolves.toBe("done");
    expect(header(calls[0], "X-XSRF-TOKEN")).toBe("stale");
    expect(header(calls[2], "X-XSRF-TOKEN")).toBe("fresh");
  });

  it("maps errors to ApiError with code, fields and Retry-After", async () => {
    responses.push(() => json(429, { success: false, error: { code: "OTP_RESEND_TOO_SOON", message: "Please wait" }, timestamp: "t" }, { "Retry-After": "42" }));
    document.cookie = "XSRF-TOKEN=t; path=/";
    const err = await api("POST", "/api/v1/auth/customer/request-otp", { phone: "1" }).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 429, code: "OTP_RESEND_TOO_SOON", message: "Please wait", retryAfterSeconds: 42 });
  });

  it("announces SESSION_EXPIRED so the app can show the notice", async () => {
    const listener = vi.fn();
    window.addEventListener(SESSION_EXPIRED_EVENT, listener);
    responses.push(() => json(401, { success: false, error: { code: "SESSION_EXPIRED", message: "expired" }, timestamp: "t" }));
    await expect(api("GET", "/api/v1/auth/staff/me")).rejects.toMatchObject({ code: "SESSION_EXPIRED" });
    expect(listener).toHaveBeenCalledOnce();
    window.removeEventListener(SESSION_EXPIRED_EVENT, listener);
  });

  it("reports network failures and non-JSON responses safely", async () => {
    responses.push(() => { throw new TypeError("Failed to fetch"); });
    await expect(api("GET", "/x")).rejects.toMatchObject({ code: "NETWORK_ERROR", status: 0 });
    responses.push(() => new Response("<html>502</html>", { status: 502, headers: { "content-type": "text/html" } }));
    await expect(api("GET", "/x")).rejects.toMatchObject({ code: "HTTP_502" });
  });
});

describe("formatting and redirects", () => {
  it("formats rupees and phones, never inventing a price", () => {
    expect(formatInr("1250.50")).toMatch(/₹\s?1,250\.5/);
    expect(formatInr(null)).toBeNull();
    expect(formatInr("abc")).toBeNull();
    expect(formatIndianPhone("+919876543210")).toBe("+91 98765 43210");
  });

  it("only allows same-site relative redirects after login", () => {
    expect(safeNext("/account", "/")).toBe("/account");
    expect(safeNext("https://evil.example", "/")).toBe("/");
    expect(safeNext("//evil.example", "/")).toBe("/");
    expect(safeNext("/\\evil.example", "/")).toBe("/");
  });
});
