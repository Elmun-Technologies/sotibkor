import { describe, expect, it } from "vitest";
import { rememberScore, takeScore } from "../scoreCache";
import type { ScoreResult } from "../scoring";

const score = { total: 70 } as unknown as ScoreResult;

describe("scoreCache", () => {
  it("foydalanuvchi+sessiya bo'yicha bir marta qaytaradi", () => {
    rememberScore("u1", "s1", score, 1000);
    expect(takeScore("u2", "s1", 1000)).toBeNull();
    expect(takeScore("u1", "s1", 1000)).toBe(score);
    expect(takeScore("u1", "s1", 1000)).toBeNull();
  });

  it("muddati o'tganini qaytarmaydi", () => {
    rememberScore("u1", "s2", score, 0);
    expect(takeScore("u1", "s2", 2 * 60 * 60 * 1000)).toBeNull();
  });
});
