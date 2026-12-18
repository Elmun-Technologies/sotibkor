import { describe, expect, it } from "vitest";
import { cleanPersonaStream, createPersonaCleaner } from "../personaText";

function run(chunks: string[]): string {
  const c = createPersonaCleaner();
  return chunks.map((x) => c.push(x)).join("") + c.flush();
}

async function collect(chunks: string[]): Promise<string> {
  async function* src() {
    for (const c of chunks) yield c;
  }
  let out = "";
  for await (const c of cleanPersonaStream(src())) out += c;
  return out;
}

describe("personaText", () => {
  it("yorliq va sahna izohini olib tashlaydi", () => {
    expect(run(["Mijoz: *kul", "adi* Qimmat-ku, aka!"])).toBe(
      "Qimmat-ku, aka!",
    );
  });

  it("bo'laklar chegarasida ishlaydi", () => {
    expect(run(["Ha ", "endi, ", "[o'yla", "b] mayli. 😊"])).toBe(
      "Ha endi,  mayli. ",
    );
  });

  it("qalin matnni (markdown) matn sifatida qoldiradi", () => {
    expect(run(["Bu **juda** qimmat narsa, aka, chegirma yo'qmi?"])).toBe(
      "Bu juda qimmat narsa, aka, chegirma yo'qmi?",
    );
  });

  it("yopilmagan yulduzcha qolgan javobni yutmaydi", () => {
    const long = "aka bu narx menga to'g'ri kelmaydi, boshqa joyda arzonroq";
    expect(run(["Ha * ", long])).toContain("boshqa joyda arzonroq");
  });

  it("qisqa javobni flush'da qaytaradi", () => {
    expect(run(["Ha."])).toBe("Ha.");
    expect(run(["MIJOZ: Yo'q."])).toBe("Yo'q.");
  });

  it("oqim o'rami bo'sh bo'laklarni tashlaydi", async () => {
    expect(await collect(["", "Klient — ", "Salom, ", "eshitaman."])).toBe(
      "Salom, eshitaman.",
    );
  });
});
