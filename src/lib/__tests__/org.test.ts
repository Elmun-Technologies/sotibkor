import { describe, expect, it } from "vitest";
import {
  INVITE_CODE_RE,
  inactiveMembers,
  inviteUrl,
  memberToTeamRow,
  newInviteCode,
  orgError,
  orgTotals,
  parsePeriod,
  type OrgMember,
} from "@/lib/org";

const NOW = Date.parse("2026-12-25T12:00:00Z");
const member = (over: Partial<OrgMember>): OrgMember => ({
  id: "u", name: "Ali", email: null, role: "member", teamId: null, streakDays: 2, weakObjection: "narx",
  level: "stajyor", xp: 0, joinedAt: null, finished: 4, avg: 70, best: 80, minutes: 20,
  lastActive: "2026-12-25T09:00:00Z",
  funnel: { kontakt: 80, ehtiyoj: 60, prezentatsiya: 70, etiroz: 50, yopish: 40 },
  portfolioSlug: null, ...over,
});

describe("org helpers", () => {
  it("makes unguessable invite codes that the API accepts", () => {
    const codes = new Set(Array.from({ length: 200 }, () => newInviteCode()));
    expect(codes.size).toBe(200);
    for (const c of codes) expect(c).toMatch(INVITE_CODE_RE);
    expect(inviteUrl("https://sotibkor.uz/", "abc")).toBe("https://sotibkor.uz/taklif/abc");
  });

  it("maps SQL errors to safe codes", () => {
    expect(orgError('new row ... "not_manager"')).toEqual({ code: "not_manager", status: 403 });
    expect(orgError("invite_invalid")).toEqual({ code: "invite_invalid", status: 404 });
    expect(orgError("connection refused at 10.0.0.1")).toEqual({ code: "org_failed", status: 502 });
  });

  it("parses period and maps members to team rows", () => {
    expect(parsePeriod("7")).toBe(7);
    expect(parsePeriod("365")).toBe(30);
    const row = memberToTeamRow(member({}), 20, NOW);
    expect(row).toMatchObject({ name: "Ali", done: 4, target: 20, avg: 70, lastActiveHours: 3, weakObjection: "narx" });
    expect(memberToTeamRow(member({ lastActive: null }), 20, NOW).lastActiveHours).toBe(24 * 365);
  });

  it("finds inactive staff and weights the average by finished calls", () => {
    const list = [
      member({ id: "a" }),
      member({ id: "b", finished: 0, avg: 0, minutes: 0 }),
      member({ id: "c", lastActive: "2026-12-10T00:00:00Z", finished: 1, avg: 40 }),
      member({ id: "o", role: "owner", finished: 0 }),
    ];
    expect(inactiveMembers(list, NOW).map((m) => m.id)).toEqual(["b", "c"]);
    expect(orgTotals(list)).toEqual({ members: 4, trained: 2, finished: 5, minutes: 60, avg: 64 });
  });
});
