import { describe, expect, it } from "vitest";
import { buildTtsForm, clampTts, resolveMediaUrl } from "../aisha";

describe("aisha (hujjatdagi format)", () => {
  it("o'rnatilgan ovoz: model + mood, o'z ovozi: voice_id", () => {
    const f = buildTtsForm("Salom", "Gulnoza");
    expect(f.get("transcript")).toBe("Salom");
    expect(f.get("language")).toBe("uz");
    expect(f.get("model")).toBe("Gulnoza");
    expect(f.get("mood")).toBe("Neutral");
    const custom = buildTtsForm("Salom", "42");
    expect(custom.get("voice_id")).toBe("42");
    expect(custom.get("model")).toBeNull();
    expect(custom.get("mood")).toBeNull();
  });

  it("audio_path faqat Aisha xostidan olinadi (SSRF himoyasi)", () => {
    const base = "https://back.aisha.group";
    expect(resolveMediaUrl("/media/tts_audios/a.wav", base)).toBe(
      "https://back.aisha.group/media/tts_audios/a.wav",
    );
    expect(() => resolveMediaUrl("http://169.254.169.254/x", base)).toThrow();
    expect(() => resolveMediaUrl("https://evil.example/a.wav", base)).toThrow();
  });

  it("1000 belgidan uzun matnni so'z chegarasida kesadi", () => {
    const long = "so'z ".repeat(400);
    const out = clampTts(long);
    expect(out.length).toBeLessThanOrEqual(1000);
    expect(out.endsWith("so'z")).toBe(true);
  });
});

import { encodeWav, needsWav } from "../wav";

describe("wav", () => {
  it("16 kHz mono PCM16 sarlavhasini to'g'ri yozadi", () => {
    const buf = encodeWav(new Float32Array([0, 1, -1, 0.5]), 16000);
    const v = new DataView(buf);
    const tag = (o: number) => String.fromCharCode(...new Uint8Array(buf, o, 4));
    expect(tag(0)).toBe("RIFF");
    expect(tag(8)).toBe("WAVE");
    expect(v.getUint32(24, true)).toBe(16000);
    expect(v.getUint16(22, true)).toBe(1);
    expect(v.getUint32(40, true)).toBe(8);
    expect(v.getInt16(46, true)).toBe(0x7fff);
    expect(v.getInt16(48, true)).toBe(-0x8000);
  });
  it("faqat webm o'giriladi", () => {
    expect(needsWav("audio/webm;codecs=opus")).toBe(true);
    expect(needsWav("audio/mp4")).toBe(false);
  });
});
