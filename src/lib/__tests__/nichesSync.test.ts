import { describe, expect, it } from "vitest";
import { NICHES, NICHE_CATEGORIES, getScenario } from "@/lib/scenario";
import { mergeScenarios } from "@/lib/scenarioSync";
import { findLesson, lessonTrainerHref } from "@/lib/curriculum";
import { normalizeUzbek } from "@/lib/uzText";
import type { Scenario } from "@/lib/scenario";

const sc = (id: string, updatedAt: number): Scenario => ({
  id, title: id, industry: "Soha", product: "Mahsulot", price: "", usp: "", customer: "",
  objections: [], goal: "", persona: "qimmatchi", soha: "bozor", updatedAt,
});

describe("niche library", () => {
  it("has 100+ valid, unique niches in known categories", () => {
    expect(NICHES.length).toBeGreaterThanOrEqual(100);
    expect(new Set(NICHES.map((n) => n.key)).size).toBe(NICHES.length);
    for (const n of NICHES) {
      expect(NICHE_CATEGORIES[n.category], n.key).toBeTruthy();
      expect(n.objections.length, n.key).toBeGreaterThanOrEqual(2);
      expect(n.key).toMatch(/^[a-z0-9-]+$/);
    }
  });

  it("niche texts already follow Uzbek spelling (normalizer changes nothing)", () => {
    for (const n of NICHES) {
      for (const text of [n.title, n.product, n.usp, n.customer, n.goal, ...n.objections]) {
        expect(normalizeUzbek(text), `${n.key}: ${text}`).toBe(text);
      }
    }
  });

  it("opens a library niche as a scenario and builds niche lesson links", () => {
    const s = getScenario("niche:suv-filtri");
    expect(s).toMatchObject({ industry: "Suv filtrlari", nicheKey: "suv-filtri" });
    expect(getScenario("niche:yoq")).toBeNull();
    const lesson = findLesson("narx_etirozi")!;
    const href = lessonTrainerHref(lesson, "suv-filtri");
    expect(href).toContain("lesson=narx_etirozi");
    expect(href).toContain("ssenariy=niche%3Asuv-filtri");
    expect(lessonTrainerHref(lesson)).not.toContain("ssenariy");
  });
});

describe("scenario sync merge", () => {
  it("newer side wins, new local is pushed, tombstones delete remote", () => {
    const local = [sc("a", 200), sc("b", 100), sc("new", 50)];
    const remote = [
      { ...sc("a", 100), deleted: false, updatedAt: 100 },
      { ...sc("b", 300), deleted: false, updatedAt: 300 },
      { ...sc("c", 10), deleted: false, updatedAt: 10 },
      { ...sc("gone", 400), deleted: true, updatedAt: 400 },
    ];
    const r = mergeScenarios(local, remote, { c: 20 });
    expect(r.merged.map((s) => s.id).sort()).toEqual(["a", "b", "new"]);
    expect(r.merged.find((s) => s.id === "b")?.updatedAt).toBe(300);
    expect(r.toPush.map((s) => s.id).sort()).toEqual(["a", "new"]);
    expect(r.toDeleteRemote).toEqual(["c"]);
  });

  it("remote deletion removes an older local copy", () => {
    const r = mergeScenarios([sc("x", 100)], [{ ...sc("x", 0), deleted: true, updatedAt: 200 }], {});
    expect(r.merged).toEqual([]);
    expect(r.toPush).toEqual([]);
  });
});
