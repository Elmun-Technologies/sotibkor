import { describe, expect, it } from "vitest";
import {
  localDay,
  statsFromSessions,
  type LocalSession,
} from "../localSessions";

function at(iso: string, hour = 12): number {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d, hour).getTime();
}
const s = (iso: string, total = 70): LocalSession => ({
  id: iso + total,
  at: at(iso),
  soha: "bank",
  persona: "qimmatchi",
  level: 2,
  total,
});
const xp = (x: LocalSession) => x.total;

describe("statsFromSessions", () => {
  it("bo'sh tarix", () => {
    expect(statsFromSessions([], "2026-12-16", xp)).toEqual({
      sessionsCount: 0,
      xp: 0,
      streakDays: 0,
      longestStreak: 0,
      lastActive: null,
    });
  });

  it("ketma-ket kunlar streak, bir kunda bir nechta suhbat bitta kun", () => {
    const st = statsFromSessions(
      [s("2026-12-14"), s("2026-12-15"), s("2026-12-15", 50), s("2026-12-16")],
      "2026-12-16",
      xp,
    );
    expect(st.streakDays).toBe(3);
    expect(st.longestStreak).toBe(3);
    expect(st.xp).toBe(260);
    expect(st.lastActive).toBe("2026-12-16");
  });

  it("kecha faol bo'lsa streak saqlanadi, undan eski bo'lsa 0", () => {
    const list = [s("2026-12-10"), s("2026-12-11"), s("2026-12-15")];
    expect(statsFromSessions(list, "2026-12-16", xp).streakDays).toBe(1);
    expect(statsFromSessions(list, "2026-12-18", xp).streakDays).toBe(0);
    expect(statsFromSessions(list, "2026-12-18", xp).longestStreak).toBe(2);
  });

  it("localDay mahalliy sanani beradi", () => {
    expect(localDay(at("2026-01-05", 23))).toBe("2026-01-05");
  });
});
