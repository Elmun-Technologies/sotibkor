import { describe, expect, it } from "vitest";
import dars from "@/i18n/dars.json";
import {
  ALL_LESSONS,
  CURRICULUM,
  QUIZ_SIZE,
  curriculumStars,
  findLesson,
  isLessonPassed,
  isLessonUnlocked,
  lessonProgress,
  nextLesson,
  passedUnits,
  starsForScore,
} from "../curriculum";

describe("findLesson", () => {
  it("mavjud id uchun darsni topadi", () => {
    expect(findLesson("ochilish")?.id).toBe("ochilish");
  });
  it("noma'lum id uchun undefined qaytaradi", () => {
    expect(findLesson("yoq_bunday_dars")).toBeUndefined();
  });
});

describe("kurs tuzilmasi", () => {
  it("7 daraja, har biri imtihon bilan tugaydi", () => {
    expect(CURRICULUM.length).toBe(7);
    for (const u of CURRICULUM) {
      expect(u.lessons[u.lessons.length - 1].kind, u.id).toBe("exam");
    }
  });
  it("har oddiy darsda nazariya, misol va 3 savollik test bor", () => {
    const L = dars.lessons as Record<string, { tips?: string[]; example?: unknown; quiz?: { options: string[]; answer: number }[] }>;
    for (const l of ALL_LESSONS) {
      expect(L[l.id], l.id).toBeDefined();
      if (l.kind === "exam") continue;
      expect(L[l.id].tips?.length, l.id).toBeGreaterThanOrEqual(3);
      expect(L[l.id].example, l.id).toBeDefined();
      expect(L[l.id].quiz?.length, l.id).toBe(QUIZ_SIZE);
      for (const q of L[l.id].quiz ?? []) {
        expect(q.answer).toBeGreaterThanOrEqual(0);
        expect(q.answer).toBeLessThan(q.options.length);
      }
    }
  });
});

const STORE = {
  ochilish: { best: 82, last: 82, timeSec: 240, quiz: 3 },
  ehtiyoj: { best: 80, last: 60, timeSec: 300, quiz: 1 },
  birinchi_otkaz: { best: 40, last: 40, timeSec: 100, quiz: 2 },
};

describe("o'tish qoidasi", () => {
  it("mashq ≥ 75 va test ≥ 2/3 bo'lsa o'tilgan", () => {
    expect(isLessonPassed("ochilish", STORE)).toBe(true);
    expect(isLessonPassed("ehtiyoj", STORE)).toBe(false); // test 1/3
    expect(isLessonPassed("birinchi_otkaz", STORE)).toBe(false); // ball 40
  });
  it("imtihonda faqat ball hisoblanadi", () => {
    expect(isLessonPassed("imtihon_asoslar", { imtihon_asoslar: { best: 76, last: 76, timeSec: 1 } })).toBe(true);
  });
});

describe("lessonProgress", () => {
  it("o'tilgan dars 100%, o'tilmagani 99 dan oshmaydi", () => {
    expect(lessonProgress("ochilish", STORE).completion).toBe(100);
    const p = lessonProgress("ehtiyoj", STORE);
    expect(p.completion).toBeLessThan(100);
    expect(p.score).toBe(60);
    expect(p.quiz).toBe(1);
  });
  it("natija yo'q — 0%", () => {
    const p = lessonProgress("ochilish", {});
    expect(p.completion).toBe(0);
    expect(p.score).toBeNull();
    expect(p.passed).toBe(false);
  });
});

describe("starsForScore", () => {
  it("chegaralar", () => {
    expect(starsForScore(95)).toBe(3);
    expect(starsForScore(85)).toBe(2);
    expect(starsForScore(75)).toBe(1);
    expect(starsForScore(74)).toBe(0);
  });
});

describe("isLessonUnlocked", () => {
  it("birinchi dars doim ochiq", () => {
    expect(isLessonUnlocked(ALL_LESSONS[0].id, {})).toBe(true);
  });
  it("oldingi dars o'tilgandagina ochiladi", () => {
    expect(isLessonUnlocked("ehtiyoj", STORE)).toBe(true);
    expect(isLessonUnlocked("birinchi_otkaz", STORE)).toBe(false);
    expect(isLessonUnlocked("ehtiyoj", {})).toBe(false);
  });
});

describe("daraja va keyingi dars", () => {
  it("nextLesson tartib bo'yicha", () => {
    expect(nextLesson("ochilish")?.id).toBe("ehtiyoj");
    expect(nextLesson(ALL_LESSONS[ALL_LESSONS.length - 1].id)).toBeNull();
  });
  it("imtihon o'tilsa daraja o'tilgan", () => {
    expect(passedUnits({ imtihon_asoslar: { best: 80, last: 80, timeSec: 1 } })).toEqual(["asoslar"]);
  });
  it("yulduzlar jami", () => {
    const { earned, total } = curriculumStars(STORE);
    expect(total).toBe(ALL_LESSONS.length * 3);
    expect(earned).toBe(2); // 82 → 1, 80 → 1, 40 → 0
  });
});

describe("dars vaziyatlari", () => {
  it("har vaziyatning persona va baholovchi prompti bor", async () => {
    const fs = await import("node:fs");
    const { SITUATIONS } = await import("@/lib/curriculum");
    for (const key of SITUATIONS) {
      expect(fs.existsSync(`prompts/vaziyatlar/${key}.md`), key).toBe(true);
      expect(fs.existsSync(`prompts/vaziyatlar/${key}.maqsad.md`), key).toBe(true);
    }
    const used = new Set(ALL_LESSONS.map((l) => l.situation).filter(Boolean));
    expect([...used].sort()).toEqual([...SITUATIONS].sort());
  });

  it("vaziyat faqat curriculum orqali olinadi", async () => {
    const { lessonSituation } = await import("@/lib/curriculum");
    expect(lessonSituation("kotibdan_otish")).toBe("kotib");
    expect(lessonSituation("ochilish")).toBeNull();
    expect(lessonSituation("../../etc/passwd")).toBeNull();
    expect(lessonSituation(42)).toBeNull();
  });

  it("yangi bo'lim qo'shilsa ham o'tilgan dars ochiq qoladi", async () => {
    const { isLessonUnlocked } = await import("@/lib/curriculum");
    const store = { narx_etirozi: { best: 90, last: 90, quiz: 3 } } as never;
    expect(isLessonUnlocked("narx_etirozi", store)).toBe(true);
    expect(isLessonUnlocked("ishonch_etirozi", store)).toBe(true);
    expect(isLessonUnlocked("savol_bilan_taqdimot", store)).toBe(false);
  });
});
