import { describe, expect, it } from "vitest";
import { loadPrompt } from "../llm";
import { PERSONALAR, PERSONA_KEYS } from "../content";

describe("prompt fayllari", () => {
  it("persona fayllari o'zgarmas (prefiks keshi uchun) — o'zgaruvchi yo'q", async () => {
    for (const key of PERSONA_KEYS) {
      const text = await loadPrompt(PERSONALAR[key].promptFile);
      expect(text, key).not.toMatch(/\{\{\w+\}\}/);
      expect(text, key).toMatch(/Yumshash mantig'i/);
    }
    expect(await loadPrompt("personas/_ovoz.md")).not.toMatch(/\{\{/);
    const til = await loadPrompt("personas/_til.md");
    expect(til).not.toMatch(/\{\{/);
    // h/x qoidasi promptda bo'lishi shart (TTS "xozir" deb o'qimasin).
    expect(til).toMatch(/\*\*h\*\* va \*\*x\*\*/);
  });

  it("vaziyat, mahsulot va baholovchi promptlarida o'zgaruvchi qolmaydi", async () => {
    const vaziyat = await loadPrompt("personas/_vaziyat.md", {
      soha: "Bank",
      mahsulot: "karta",
      level: 3,
      rejim: "qo'ng'iroq",
      til_rejimi: "aralash",
      mijoz_ismi: "Akmal",
    });
    expect(vaziyat).not.toMatch(/\{\{/);
    expect(vaziyat).toContain("Qiyinlik darajang: 3");
    const mahsulot = await loadPrompt("personas/_mahsulot.md", {
      product: "CRM",
      usp: "—",
      audience: "—",
    });
    expect(mahsulot).not.toMatch(/\{\{/);
    const score = await loadPrompt("scoring/baholovchi.md", {
      soha: "bank",
      persona: "qimmatchi",
      level: 2,
      mahsulot: "karta",
      fokus: "narx",
      vaziyat: "oddiy savdo suhbati",
      rejim: "telefon",
    });
    expect(score).not.toMatch(/\{\{/);
    expect(score).toContain("JSON");
  });

  it("qiymat ichidagi {{...}} ikkinchi marta ochilmaydi", async () => {
    const text = await loadPrompt("personas/_fokus.md", { fokus: "{{fokus}}" });
    expect(text).toContain("**{{fokus}}**");
  });
});
