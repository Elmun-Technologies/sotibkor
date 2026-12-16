import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatTurn } from "../llm";

const completeOnce = vi.fn();
vi.mock("../llm", async (orig) => {
  const real = await orig<typeof import("../llm")>();
  return { ...real, completeOnce: (...a: unknown[]) => completeOnce(...a) };
});

const {
  normalizeScore,
  quoteInTranscript,
  isTooShortToScore,
  scoreSession,
  TranscriptTooShortError,
} = await import("../scoring");

const T: ChatTurn[] = [
  { role: "user", content: "Assalomu alaykum, men Sotibkor kompaniyasidanman." },
  { role: "assistant", content: "Ha, eshitaman. Qimmat emasmi?" },
  { role: "user", content: "Narxi besh yuz ming, lekin chegirma qilib beraman." },
  { role: "assistant", content: "Boshqa joyda arzon-ku." },
  { role: "user", content: "Mayli, xohlasangiz o'ylab ko'ring." },
];

const good = {
  total: 99,
  breakdown: {
    salomlashish: 8.4,
    ehtiyoj_aniqlash: "12",
    otkazlarga_ishlov: 45,
    closing: -3,
    ohang: 15,
  },
  mistakes: [
    { quote: "lekin chegirma qilib beraman", why: "Darrov chegirma.", better: "Qiymatini tushuntiring." },
    { quote: "Men sizga eng zo'r narsani taklif qilaman", why: "To'qilgan.", better: "-" },
    { quote: "xohlasangiz o'ylab ko'ring", why: "Yopmadi.", better: "Keyingi qadamni so'rang." },
    { quote: "Mayli", why: "x", better: "y" },
    { quote: "", why: "bo'sh", better: "bo'sh" },
  ],
  strengths: ["Iliq salomlashdi.", "", "Narxni aytdi.", "Ortiqcha"],
  closed: "false",
  xp_awarded: 9999,
};

describe("normalizeScore", () => {
  it("ballarni yaxlitlaydi/cheklaydi va total'ni yig'indidan hisoblaydi", () => {
    const r = normalizeScore(JSON.stringify(good), T);
    expect(r.breakdown).toEqual({
      salomlashish: 8,
      ehtiyoj_aniqlash: 12,
      otkazlarga_ishlov: 30,
      closing: 0,
      ohang: 15,
    });
    expect(r.total).toBe(65);
    expect(r.closed).toBe(false);
  });

  it("to'qilgan iqtibosni tashlaydi, ko'pi bilan 3 xato va 2 kuchli tomon qoldiradi", () => {
    const r = normalizeScore(JSON.stringify(good), T);
    expect(r.mistakes.map((m) => m.quote)).toEqual([
      "lekin chegirma qilib beraman",
      "xohlasangiz o'ylab ko'ring",
      "Mayli",
    ]);
    expect(r.strengths).toEqual(["Iliq salomlashdi.", "Narxni aytdi."]);
  });

  it("buzuq javobda xato tashlaydi", () => {
    expect(() => normalizeScore("salom", T)).toThrow();
    expect(() => normalizeScore("[]", T)).toThrow();
    expect(() => normalizeScore(JSON.stringify({ ...good, breakdown: {} }), T)).toThrow();
    expect(() => normalizeScore(JSON.stringify({ ...good, mistakes: [] }), T)).toThrow();
  });
});

describe("quoteInTranscript", () => {
  it("tinish belgisi va katta-kichik harfga qaramaydi", () => {
    expect(quoteInTranscript("NARXI BESH YUZ MING!", T)).toBe(true);
    expect(quoteInTranscript("narxi besh yuz ming lekin chegirma qilaman", T)).toBe(true);
    expect(quoteInTranscript("butunlay boshqa gap aytildi bu yerda", T)).toBe(false);
  });
});

describe("isTooShortToScore", () => {
  it("bitta replika yoki juda kam so'z — qisqa", () => {
    expect(isTooShortToScore([{ role: "user", content: "Alo" }])).toBe(true);
    expect(
      isTooShortToScore([
        { role: "user", content: "Alo" },
        { role: "user", content: "Salom" },
      ]),
    ).toBe(true);
    expect(isTooShortToScore(T)).toBe(false);
  });
});

describe("scoreSession", () => {
  beforeEach(() => completeOnce.mockReset());

  it("qisqa suhbatda LLM chaqirilmaydi", async () => {
    await expect(
      scoreSession({ soha: "bank", persona: "qimmatchi", level: 2, transcript: T.slice(0, 1) }),
    ).rejects.toBeInstanceOf(TranscriptTooShortError);
    expect(completeOnce).not.toHaveBeenCalled();
  });

  it("JSON rejimida chaqiradi va xp'ni serverda hisoblaydi", async () => {
    completeOnce.mockResolvedValueOnce(JSON.stringify(good));
    const r = await scoreSession({ soha: "bank", persona: "qimmatchi", level: 6, transcript: T });
    expect(completeOnce).toHaveBeenCalledTimes(1);
    expect(completeOnce.mock.calls[0][0]).toMatchObject({ json: true, temperature: 0.2 });
    expect(r.total).toBe(65);
    expect(r.xp_awarded).not.toBe(9999);
  });

  it("buzuq JSON'da bir marta qayta so'raydi", async () => {
    completeOnce.mockResolvedValueOnce("oops").mockResolvedValueOnce(JSON.stringify(good));
    const r = await scoreSession({ soha: "bank", persona: "qimmatchi", level: 2, transcript: T });
    expect(completeOnce).toHaveBeenCalledTimes(2);
    expect(r.total).toBe(65);
  });

  it("tarmoq xatosida qayta so'ramaydi (completeOnce o'zi qayta uradi)", async () => {
    completeOnce.mockRejectedValueOnce(new Error("timeout"));
    await expect(
      scoreSession({ soha: "bank", persona: "qimmatchi", level: 2, transcript: T }),
    ).rejects.toThrow("timeout");
    expect(completeOnce).toHaveBeenCalledTimes(1);
  });
});
