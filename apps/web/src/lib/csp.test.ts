import { describe, expect, it } from "vitest";
import { contentSecurityPolicy } from "./csp";

const parse = (p: string) => Object.fromEntries(p.split("; ").map((d) => { const [k, ...v] = d.split(" "); return [k, v]; }));

describe("content security policy", () => {
  it("allows only the Razorpay hosts Checkout needs on customer pages", () => {
    const p = parse(contentSecurityPolicy({ dev: false, razorpay: true, apiBaseUrl: "https://caffinogrand.in", siteUrl: "https://caffinogrand.in" }));
    expect(p["script-src"]).toEqual(["'self'", "'unsafe-inline'", "https://checkout.razorpay.com"]);
    expect(p["frame-src"]).toEqual(["https://www.google.com", "https://api.razorpay.com", "https://checkout.razorpay.com"]);
    expect(p["connect-src"]).toEqual(["'self'", "https://caffinogrand.in", "wss://caffinogrand.in", "https://api.razorpay.com", "https://lumberjack.razorpay.com"]);
    expect(p["object-src"]).toEqual(["'none'"]);
    expect(p["frame-ancestors"]).toEqual(["'none'"]);
    expect(p["upgrade-insecure-requests"]).toEqual([]);
    expect(Object.values(p).flat().join(" ")).not.toMatch(/\*|'unsafe-eval'/);
  });

  it("admin pages get the same policy without Razorpay", () => {
    const p = contentSecurityPolicy({ dev: false, razorpay: false, apiBaseUrl: "https://caffinogrand.in", siteUrl: "https://caffinogrand.in" });
    expect(p).not.toContain("razorpay");
  });

  it("local development allows the local API, its WebSocket and dev tooling, without forcing HTTPS", () => {
    const p = parse(contentSecurityPolicy({ dev: true, razorpay: true, apiBaseUrl: "http://localhost:8080" }));
    expect(p["connect-src"]).toEqual(expect.arrayContaining(["http://localhost:8080", "ws://localhost:8080"]));
    expect(p["script-src"]).toContain("'unsafe-eval'");
    expect(p["upgrade-insecure-requests"]).toBeUndefined();
    const prodLocal = parse(contentSecurityPolicy({ dev: false, razorpay: true, apiBaseUrl: "http://localhost:8080" }));
    expect(prodLocal["script-src"]).not.toContain("'unsafe-eval'");
    expect(prodLocal["upgrade-insecure-requests"]).toBeUndefined();
  });
});
