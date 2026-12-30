import { describe, expect, it } from "vitest";
import admin from "@/i18n/admin.json";
import { VOICE_COMPARE_SOURCES } from "@/lib/settings/voiceSources";

describe("ovoz xizmatlarini solishtirish", () => {
  const compare = admin.settings.compare;

  it("har qatorda barcha ustunlar va kamida bitta rasmiy manba bor", () => {
    expect(compare.rows.map((r) => r.key)).toEqual(["aisha", "voicelab", "elevenlabs", "azure", "yandex"]);
    for (const row of compare.rows) {
      for (const col of ["uzbek", "stt", "realtime", "tts", "price", "notes"] as const) {
        expect(row[col].trim().length).toBeGreaterThan(3);
      }
      const sources = VOICE_COMPARE_SOURCES[row.key] ?? [];
      expect(sources.length).toBeGreaterThan(0);
      for (const u of sources) expect(u.startsWith("https://")).toBe(true);
    }
  });

  it("A/B namuna matni 300 belgidan oshmaydi", () => {
    expect(compare.ab.sample.length).toBeLessThanOrEqual(300);
  });
});
