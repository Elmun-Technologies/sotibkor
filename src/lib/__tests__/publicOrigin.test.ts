import { afterEach, describe, expect, it, vi } from "vitest";
import { allowedOrigins, publicOrigin } from "../publicOrigin";
import { rejectCrossOrigin } from "../apiSecurity";

// Standalone server request.url'ni HOSTNAME:PORT dan quradi.
function req(headers: Record<string, string>) {
  return new Request("http://0.0.0.0:3000/api/chat", {
    method: "POST",
    headers,
  });
}

afterEach(() => vi.unstubAllEnvs());

describe("publicOrigin", () => {
  it("proxy header'laridan brauzer origin'ini oladi", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    const r = req({
      host: "internal:3000",
      "x-forwarded-host": "sotibkor.uz",
      "x-forwarded-proto": "https",
    });
    expect(publicOrigin(r)).toBe("https://sotibkor.uz");
  });

  it("NEXT_PUBLIC_SITE_URL ustun turadi", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://app.sotibkor.uz/");
    expect(publicOrigin(req({ host: "0.0.0.0:3000" }))).toBe(
      "https://app.sotibkor.uz",
    );
  });
});

describe("rejectCrossOrigin", () => {
  it("proxy ortida bir xil origin'dagi POST'ni o'tkazadi", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    const r = req({
      origin: "https://sotibkor.uz",
      host: "sotibkor.uz",
      "x-forwarded-proto": "https",
    });
    expect(allowedOrigins(r).has("https://sotibkor.uz")).toBe(true);
    expect(rejectCrossOrigin(r)).toBeNull();
  });

  it("begona origin'ni 403 qiladi", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    const r = req({
      origin: "https://evil.com",
      host: "sotibkor.uz",
      "x-forwarded-proto": "https",
    });
    expect(rejectCrossOrigin(r)?.status).toBe(403);
  });
});
