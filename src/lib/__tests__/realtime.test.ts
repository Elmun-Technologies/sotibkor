import { describe, expect, it } from "vitest";
import { signRealtimeToken, verifyRealtimeToken } from "@/lib/realtimeToken";
import { filterUpstreamMessage, verifyToken } from "../../../realtime/stt-proxy.mjs";

const SECRET = "x".repeat(40);

describe("realtime STT token", () => {
  it("signs in Next and verifies in the proxy with the same format", () => {
    const token = signRealtimeToken({ u: "user-1", s: "sess-1" }, SECRET, 60, 1_000_000);
    const a = verifyRealtimeToken(token, SECRET, 1_000_000);
    const b = verifyToken(token, SECRET, 1_000_000);
    expect(a).toMatchObject({ u: "user-1", s: "sess-1" });
    expect(b).toEqual(a);
  });

  it("rejects tampered, expired or foreign tokens", () => {
    const token = signRealtimeToken({ u: "u", s: "s" }, SECRET, 60, 1_000_000);
    const [body, sig] = token.split(".");
    expect(verifyToken(`${body}x.${sig}`, SECRET, 1_000_000)).toBeNull();
    expect(verifyToken(token, "y".repeat(40), 1_000_000)).toBeNull();
    expect(verifyToken(token, SECRET, 1_000_000 + 61_000)).toBeNull();
    expect(verifyRealtimeToken("garbage", SECRET)).toBeNull();
  });

  it("forwards only safe upstream fields", () => {
    expect(
      filterUpstreamMessage(JSON.stringify({ type: "transcription", text: "salom", partial: true, session_id: "s", user_id: "u" })),
    ).toEqual({ type: "transcription", text: "salom", partial: true, segment_event: null });
    expect(filterUpstreamMessage(JSON.stringify({ type: "error", code: "insufficient_balance", message: "x" }))).toEqual({
      type: "error",
      code: "insufficient_balance",
    });
    expect(filterUpstreamMessage("not json")).toBeNull();
    expect(filterUpstreamMessage(JSON.stringify({ type: "other" }))).toBeNull();
  });
});
