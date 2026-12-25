import { describe, expect, it } from "vitest";
import {
  buildPortfolioInput,
  computeVerifiedStats,
  isPortfolioSlug,
  newPortfolioSlug,
  stripContacts,
} from "../portfolio";

describe("portfolio", () => {
  it("telefon va emailni olib tashlaydi, yil oralig'iga tegmaydi", () => {
    expect(stripContacts("Ali, +998 90 123 45 67, ali@mail.uz")).toBe("Ali, ,");
    expect(stripContacts("2025-2026 yil")).toBe("2025-2026 yil");
  });

  it("kiritilgan ma'lumotni tozalaydi", () => {
    const p = buildPortfolioInput({
      displayName: "<b>Sardor</b>",
      isPublic: "true",
      courseLevels: ["asoslar", "yoq", "asoslar"],
      sales: { deals: "120", customers: -5, period: "2025", products: "filtr" },
    });
    expect(p.displayName).toBe("bSardor/b");
    expect(p.isPublic).toBe(false); // faqat aniq true
    expect(p.courseLevels).toEqual(["asoslar"]);
    expect(p.sales.deals).toBe(120);
    expect(p.sales.customers).toBeNull();
  });

  it("faqat yakunlangan suhbatlardan statistika hisoblaydi", () => {
    const now = Date.parse("2026-12-25T00:00:00Z");
    const v = computeVerifiedStats(
      [
        { soha: "bank", level: 3, status: "finished", started_at: "2026-12-20T00:00:00Z", scores: { total: 80, strengths: ["Savol berdi"] } },
        { soha: "mebel", level: 5, status: "finished", started_at: "2026-10-01T00:00:00Z", scores: [{ total: 60, strengths: ["Savol berdi", "Tinch"] }] },
        { soha: "bank", level: 6, status: "abandoned", started_at: "2026-12-21T00:00:00Z", scores: null },
      ],
      now,
    );
    expect(v.sessions).toBe(2);
    expect(v.avgScore).toBe(70);
    expect(v.bestScore).toBe(80);
    expect(v.strongSessions).toBe(1);
    expect(v.maxLevel).toBe(5);
    expect(v.last30Days).toBe(1);
    expect(v.sohas.sort()).toEqual(["bank", "mebel"]);
    expect(v.topStrengths[0]).toBe("Savol berdi");
  });

  it("slug tasodifiy va formatga mos", () => {
    const a = newPortfolioSlug();
    expect(isPortfolioSlug(a)).toBe(true);
    expect(a).not.toBe(newPortfolioSlug());
    expect(isPortfolioSlug("../etc")).toBe(false);
  });
});
