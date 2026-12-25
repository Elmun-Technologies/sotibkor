import { describe, expect, it } from "vitest";
import { loadPrompt } from "../llm";
import {
  NICHES,
  buildScenario,
  describeScenario,
  scenarioFromNiche,
  scenarioPromptVars,
  searchNiches,
} from "../scenario";

describe("ssenariy", () => {
  it("kutubxonada kamida 40 ta to'g'ri nisha bor, kalitlar takrorlanmaydi", () => {
    expect(NICHES.length).toBeGreaterThanOrEqual(40);
    expect(new Set(NICHES.map((n) => n.key)).size).toBe(NICHES.length);
    for (const n of NICHES) {
      expect(n.objections.length, n.key).toBeGreaterThanOrEqual(3);
      expect(n.goal.length, n.key).toBeGreaterThan(5);
    }
  });

  it("qidiruv va kategoriya filtri", () => {
    expect(searchNiches("suv filtr").map((n) => n.key)).toContain("suv-filtri");
    expect(searchNiches("", "sayohat").every((n) => n.category === "sayohat")).toBe(true);
  });

  it("soha yoki mahsulotsiz ssenariy qabul qilinmaydi", () => {
    expect(buildScenario(null)).toBeNull();
    expect(buildScenario({ industry: "Suv" })).toBeNull();
    expect(buildScenario({ product: "filtr" })).toBeNull();
  });

  it("foydalanuvchi matnini tozalaydi va cheklaydi", () => {
    const s = buildScenario({
      industry: "Suv <b>filtrlari</b>",
      product: "Filtr {{level}}",
      objections: ["Qimmat", "", "x".repeat(500), ...Array(20).fill("Yana")],
      persona: "toString",
      soha: "__proto__",
    })!;
    expect(s.industry).toBe("Suv bfiltrlari/b");
    expect(s.product).toBe("Filtr level");
    expect(s.objections.length).toBe(8);
    expect(s.objections[1].length).toBe(140);
    expect(s.persona).toBe("yumshoq-lekin-olmaydi");
    expect(s.soha).toBe("bozor");
  });

  it("shablondan ssenariy va prompt to'liq to'ldiriladi", async () => {
    const n = NICHES.find((x) => x.key === "suv-filtri")!;
    const s = scenarioFromNiche(n, "id1");
    expect(s.nicheKey).toBe("suv-filtri");
    const text = await loadPrompt("personas/_ssenariy.md", scenarioPromptVars(s));
    expect(text).not.toMatch(/\{\{/);
    expect(text).toContain("Bizda qaynatib ichamiz");
    expect(describeScenario(s)).toContain("maqsadi");
  });
});
