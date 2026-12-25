import { afterEach, describe, expect, it } from "vitest";
import { estimateAudioSeconds, priceFor, sttCostMicros, tokenCostMicros, ttsCostMicros } from "@/lib/aiCost";
import { marginSummary, microsToUzs, type AiCostsReport } from "@/lib/analytics/report";

describe("AI cost", () => {
  afterEach(() => {
    delete process.env.AISHA_STT_USD_PER_MIN;
    delete process.env.AISHA_TTS_USD_PER_1K_CHARS;
  });

  it("prices tokens per model, cached input cheaper", () => {
    // Haiku 5.5: 2000 kirish (1500 keshda), 80 chiqish
    expect(tokenCostMicros("claude-haiku-5-5", { input: 2000, cached: 1500, output: 80 })).toBe(Math.round(500 * 0.1 + 1500 * 0.01 + 80 * 0.5));
    expect(priceFor("gpt-4o-mini-2024-07-18")).toEqual(priceFor("gpt-4o-mini"));
    expect(tokenCostMicros("unknown-model", { input: 1000, cached: 0, output: 1000 })).toBe(0);
  });

  it("prices Aisha audio only when configured", () => {
    expect(sttCostMicros(60)).toBe(0);
    process.env.AISHA_STT_USD_PER_MIN = "0.01";
    process.env.AISHA_TTS_USD_PER_1K_CHARS = "0.02";
    expect(sttCostMicros(90)).toBe(15_000);
    expect(ttsCostMicros(500)).toBe(10_000);
    expect(Math.round(estimateAudioSeconds(32_044, "audio/wav"))).toBe(1);
  });

  it("computes gross margin in so'm", () => {
    const costs: AiCostsReport = { totalMicros: 10_000_000, requests: 100, users: 4, trainings: 20, byKind: [], byModel: [], daily: [] };
    expect(microsToUzs(1_000_000, 12_800)).toBe(12_800);
    const m = marginSummary(1_000_000, costs, 12_800);
    expect(m.costUzs).toBe(128_000);
    expect(m.costPerTrainingUzs).toBe(6_400);
    expect(m.grossMarginUzs).toBe(872_000);
    expect(m.grossMarginRate).toBe(87.2);
  });
});
