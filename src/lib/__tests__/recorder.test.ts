import { describe, expect, it } from "vitest";
import { audioExt, pickRecorderMime, recordedMime } from "../recorder";

describe("recorder helpers", () => {
  it("qo'llanadigan birinchi formatni tanlaydi", () => {
    expect(pickRecorderMime((t) => t === "audio/mp4")).toBe("audio/mp4");
    expect(pickRecorderMime(() => false)).toBeUndefined();
  });

  it("haqiqiy MIME turini ustun qo'yadi", () => {
    expect(recordedMime("audio/mp4", "audio/webm")).toBe("audio/mp4");
    expect(recordedMime("", "audio/ogg")).toBe("audio/ogg");
    expect(recordedMime(undefined, undefined)).toBe("audio/webm");
  });

  it("kengaytmani to'g'ri chiqaradi", () => {
    expect(audioExt("audio/mp4")).toBe("m4a");
    expect(audioExt("audio/ogg;codecs=opus")).toBe("ogg");
    expect(audioExt("audio/webm;codecs=opus")).toBe("webm");
  });
});
