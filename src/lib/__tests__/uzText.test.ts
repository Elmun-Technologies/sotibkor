import { describe, expect, it } from "vitest";
import {
  createUzbekStreamNormalizer,
  cyrillicToLatin,
  normalizeApostrophes,
  normalizeUzbek,
  numberToUzbekWords,
  prepareForTts,
} from "../uzText";

describe("uzText: h/x imlosi", () => {
  it("x o'rniga h bo'lishi kerak bo'lgan so'zlarni tuzatadi", () => {
    expect(normalizeUzbek("Xa, xozir xammasi tayyor, raxmat")).toBe(
      "Ha, hozir hammasi tayyor, rahmat",
    );
    expect(normalizeUzbek("xech kim xam bilmaydi, xar kuni")).toBe(
      "hech kim ham bilmaydi, har kuni",
    );
    expect(normalizeUzbek("Maxsulotingiz qaysi soxaga mos? Maslaxat bering")).toBe(
      "Mahsulotingiz qaysi sohaga mos? Maslahat bering",
    );
    expect(normalizeUzbek("XOZIR")).toBe("HOZIR");
  });

  it("h o'rniga x bo'lishi kerak bo'lgan so'zlarni tuzatadi", () => {
    expect(normalizeUzbek("hohlamayman, harajat ko'p, hato qildingiz")).toBe(
      "xohlamayman, xarajat ko'p, xato qildingiz",
    );
    expect(normalizeUzbek("Hayr")).toBe("Xayr");
  });

  it("to'g'ri yozilgan x va h so'zlarga tegmaydi", () => {
    const ok =
      "xarid, xamir, xavotir, zaxira, taxminan, narx, oxir, xo'p, xayr, xizmat, " +
      "har xil, xola, xayol, xazina, xursand, hozir, hafta, soxta, baxt, haqiqatan";
    expect(normalizeUzbek(ok)).toBe(ok);
  });

  it("xop → xo'p", () => {
    expect(normalizeUzbek("Xop, mayli")).toBe("Xo'p, mayli");
  });
});

describe("uzText: apostrof va kirill", () => {
  it("apostrof variantlarini bitta shaklga keltiradi", () => {
    expect(normalizeApostrophes("o‘zi g’oya bo`ladi ma’lum oʻrta")).toBe(
      "o'zi g'oya bo'ladi ma'lum o'rta",
    );
  });

  it("kirillni o'zbek lotin imlosiga o'giradi", () => {
    expect(cyrillicToLatin("Ҳозир вақтим йўқ, кейин")).toBe("Hozir vaqtim yo'q, keyin");
    expect(cyrillicToLatin("Ертага ғоя")).toBe("Yertaga g'oya");
    expect(cyrillicToLatin("xarid")).toBe("xarid");
  });
});

describe("uzText: oqim", () => {
  it("bo'lak chegarasida kesilgan so'zni to'g'ri tuzatadi", () => {
    const n = createUzbekStreamNormalizer();
    const out = [n.push("Xa, xo"), n.push("zir ra"), n.push("xmat. "), n.flush()].join("");
    expect(out).toBe("Ha, hozir rahmat. ");
  });

  it("apostrof bo'lak orasida kelsa ham so'z buzilmaydi", () => {
    const n = createUzbekStreamNormalizer();
    expect([n.push("bo"), n.push("‘ladi"), n.flush()].join("")).toBe("bo'ladi");
  });
});

describe("uzText: raqamlar (TTS)", () => {
  it("sonlarni so'z bilan aytadi", () => {
    expect(numberToUzbekWords(0)).toBe("nol");
    expect(numberToUzbekWords(15)).toBe("o'n besh");
    expect(numberToUzbekWords(1500)).toBe("ming besh yuz");
    expect(numberToUzbekWords(2_500_000)).toBe("ikki million besh yuz ming");
    expect(numberToUzbekWords(124)).toBe("yuz yigirma to'rt");
  });

  it("TTS matnini tayyorlaydi", () => {
    expect(prepareForTts("Narxi 1 500 000 so'm, 20% chegirma")).toBe(
      "Narxi bir million besh yuz ming so'm, yigirma foiz chegirma",
    );
    expect(prepareForTts("2,5 mln turadi")).toBe("ikki yarim million turadi");
    expect(prepareForTts("Xozir 3 ta qoldi")).toBe("Hozir uch ta qoldi");
  });
});
