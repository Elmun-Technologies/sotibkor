import { describe, expect, it } from "vitest";
import {
  ALL_LESSONS,
  curriculumStars,
  findLesson,
  isLessonUnlocked,
  lessonProgress,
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

const STORE = {
  ochilish: { best: 82, last: 82, timeSec: 240 },
  ehtiyoj: { best: 72, last: 60, timeSec: 300 },
  birinchi_otkaz: { best: 40, last: 40, timeSec: 100 },
};

describe("lessonProgress", () => {
  it("saqlangan natijadan progress va yulduzlarni hisoblaydi", () => {
    const p = lessonProgress("ochilish", STORE);
    expect(p.completion).toBe(100);
    expect(p.stars).toBe(2);
    expect(lessonProgress("ehtiyoj", STORE).score).toBe(60);
  });

  it("o'tilmagan urinish 100% bo'lmaydi", () => {
    const p = lessonProgress("birinchi_otkaz", STORE);
    expect(p.completion).toBeLessThan(100);
    expect(p.stars).toBe(0);
  });

  it("yangi foydalanuvchida hamma narsa 0", () => {
    const p = lessonProgress("ochilish", {});
    expect(p.completion).toBe(0);
    expect(p.stars).toBe(0);
    expect(p.score).toBeNull();
  });
});

describe("starsForScore", () => {
  it("ball chegaralari", () => {
    expect(starsForScore(90)).toBe(3);
    expect(starsForScore(70)).toBe(2);
    expect(starsForScore(50)).toBe(1);
    expect(starsForScore(49)).toBe(0);
  });
});

describe("isLessonUnlocked", () => {
  it("birinchi dars har doim ochiq", () => {
    expect(isLessonUnlocked(ALL_LESSONS[0].id, {})).toBe(true);
  });

  it("oldingi dars o'tilgan bo'lsa keyingisi ochiq", () => {
    expect(isLessonUnlocked("ehtiyoj", STORE)).toBe(true);
    expect(isLessonUnlocked("birinchi_otkaz", STORE)).toBe(true);
  });

  it("oldingi dars o'tilmagan bo'lsa keyingisi yopiq", () => {
    expect(isLessonUnlocked("ehtiyoj", {})).toBe(false);
    expect(isLessonUnlocked("narx_etirozi", STORE)).toBe(false);
  });

  it("noma'lum dars id uchun xavfsiz true qaytaradi", () => {
    expect(isLessonUnlocked("yoq_bunday_dars", {})).toBe(true);
  });
});

describe("curriculumStars", () => {
  it("umumiy yulduzlar saqlangan progressga mos yig'indi", () => {
    const { earned, total } = curriculumStars(STORE);
    expect(total).toBe(ALL_LESSONS.length * 3);
    expect(earned).toBe(4); // 82 → 2★, 72 → 2★, 40 → 0★
  });
});
