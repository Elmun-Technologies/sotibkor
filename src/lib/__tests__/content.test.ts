import { describe, expect, it } from "vitest";
import {
  PERSONALAR,
  PERSONA_KEYS,
  SOHALAR,
  SOHA_KEYS,
  TIL_REJIM_KEYS,
  isPersonaKey,
  isSohaKey,
  isTilRejimKey,
  personaForObjection,
  type PersonaKey,
  type SohaKey,
} from "../content";

const EXPECTED_SOHALAR: SohaKey[] = [
  "bank",
  "telekom",
  "talim",
  "mebel",
  "kochmas",
  "bozor",
  "fmcg",
];
const EXPECTED_PERSONALAR: PersonaKey[] = [
  "qimmatchi",
  "shubhali",
  "bandman",
  "bilagon",
  "yumshoq-lekin-olmaydi",
];

describe("SOHALAR registri", () => {
  it("kutilgan barcha sohalarni o'z ichiga oladi", () => {
    expect(new Set(SOHA_KEYS)).toEqual(new Set(EXPECTED_SOHALAR));
  });

  it("SOHA_KEYS SOHALAR kalitlariga mos", () => {
    expect(new Set(SOHA_KEYS)).toEqual(new Set(Object.keys(SOHALAR)));
  });

  it("har soha to'liq: key mos va mahsulot bo'sh emas", () => {
    for (const key of SOHA_KEYS) {
      const soha = SOHALAR[key];
      expect(soha.key).toBe(key);
      expect(soha.mahsulot.trim().length).toBeGreaterThan(0);
    }
  });
});

describe("PERSONALAR registri", () => {
  it("kutilgan 5 personani o'z ichiga oladi", () => {
    expect(new Set(PERSONA_KEYS)).toEqual(new Set(EXPECTED_PERSONALAR));
  });

  it("PERSONA_KEYS PERSONALAR kalitlariga mos", () => {
    expect(new Set(PERSONA_KEYS)).toEqual(new Set(Object.keys(PERSONALAR)));
  });

  it("har persona to'liq: key mos, promptFile personas/ ostida, mockLines bo'sh emas", () => {
    for (const key of PERSONA_KEYS) {
      const p = PERSONALAR[key];
      expect(p.key).toBe(key);
      expect(p.promptFile).toMatch(/^personas\/.+\.md$/);
      expect(p.mockLines.length).toBeGreaterThan(0);
      for (const line of p.mockLines) {
        expect(line.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it("har personaning standart ismi bor (jonli tanishtirish uchun)", () => {
    for (const key of PERSONA_KEYS) {
      expect(PERSONALAR[key].defaultName.trim().length).toBeGreaterThan(0);
    }
  });
});

describe("type guard'lar", () => {
  it("isSohaKey haqiqiy/soxta kalitlarni farqlaydi", () => {
    expect(isSohaKey("bank")).toBe(true);
    expect(isSohaKey("kosmos")).toBe(false);
  });

  it("isPersonaKey haqiqiy/soxta kalitlarni farqlaydi", () => {
    expect(isPersonaKey("qimmatchi")).toBe(true);
    expect(isPersonaKey("mehribon")).toBe(false);
  });

  it("prototip kalitlarini rad etadi", () => {
    for (const k of ["constructor", "toString", "__proto__", "hasOwnProperty"]) {
      expect(isSohaKey(k)).toBe(false);
      expect(isPersonaKey(k)).toBe(false);
    }
  });

  it("isTilRejimKey haqiqiy/soxta kalitlarni farqlaydi", () => {
    expect(isTilRejimKey("sof_ozbek")).toBe(true);
    expect(isTilRejimKey("aralash")).toBe(true);
    expect(isTilRejimKey("rus")).toBe(true);
    expect(isTilRejimKey("ingliz")).toBe(false);
  });

  it("TIL_REJIM_KEYS aynan 3 ta rejimni o'z ichiga oladi", () => {
    expect(new Set(TIL_REJIM_KEYS)).toEqual(
      new Set(["sof_ozbek", "aralash", "rus"]),
    );
  });
});

describe("personaForObjection (spaced-repetition tavsiyasi)", () => {
  it("narx e'tirozi uchun qimmatchini tavsiya qiladi", () => {
    expect(personaForObjection("narx")).toBe("qimmatchi");
  });

  it("ishonch e'tirozi uchun shubhalini tavsiya qiladi", () => {
    expect(personaForObjection("ishonch")).toBe("shubhali");
  });

  it("vaqt e'tirozi uchun bandmanni tavsiya qiladi", () => {
    expect(personaForObjection("vaqt")).toBe("bandman");
  });

  it("qaror e'tirozi uchun yumshoq-lekin-olmaydini tavsiya qiladi", () => {
    expect(personaForObjection("qaror")).toBe("yumshoq-lekin-olmaydi");
  });

  it("raqobat e'tirozi uchun bilagonni tavsiya qiladi", () => {
    expect(personaForObjection("raqobat")).toBe("bilagon");
  });

  it("mos persona bo'lmasa (ehtiyoj) yoki null bo'lsa undefined qaytaradi", () => {
    expect(personaForObjection("ehtiyoj")).toBeUndefined();
    expect(personaForObjection(null)).toBeUndefined();
  });
});
