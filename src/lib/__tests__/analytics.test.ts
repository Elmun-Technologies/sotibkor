import { describe, expect, it } from "vitest";
import { cleanPath, isBot, normalizeTouch, parseUserAgent, sanitizeProps } from "@/lib/analytics/events";
import {
  biggestDrop,
  buildPaymentInput,
  demandSplit,
  formatCompact,
  funnelSteps,
  parseRange,
  retentionMatrix,
  revenueSummary,
  rollupSources,
  type SourceRow,
} from "@/lib/analytics/report";
import { sampleReport, sampleUsers } from "@/lib/analytics/sample";
import { adminEmails, isAdminEmail } from "@/lib/adminAuth";

describe("analytics events", () => {
  it("keeps only allowed props and strips contacts", () => {
    const props = sanitizeProps("training_started", {
      soha: "bank",
      level: 3,
      secret: "x",
      niche: "tel +998 90 123 45 67 suv",
    });
    expect(props).toEqual({ soha: "bank", level: 3, niche: "tel suv" });
    expect(sanitizeProps("page_view", { a: 1 })).toEqual({});
  });

  it("cleans paths", () => {
    expect(cleanPath("/dars/ochilish?x=1#a")).toBe("/dars/ochilish");
    expect(cleanPath("https://evil.com")).toBeNull();
  });

  it("normalizes UTM, click ids and referrers", () => {
    expect(normalizeTouch({ utm_source: "Instagram", utm_medium: "Paid_Social", utm_campaign: "Dekabr" })).toMatchObject({
      source: "instagram",
      medium: "paid_social",
      campaign: "dekabr",
    });
    expect(normalizeTouch({ click: "gclid" })).toMatchObject({ source: "google", medium: "cpc" });
    expect(normalizeTouch({ referrer: "https://t.me/sotibkor" })).toMatchObject({ source: "telegram", medium: "social" });
    expect(normalizeTouch({ referrer: "https://www.google.com/" })).toMatchObject({ source: "google", medium: "organic" });
    expect(normalizeTouch({ referrer: "https://blog.example.uz/post" })).toMatchObject({ source: "blog.example.uz", medium: "referral" });
    // ichki o'tish yangi tashrif emas
    expect(normalizeTouch({ referrer: "https://sotibkor.uz/home", ownHost: "sotibkor.uz" })).toBeNull();
    expect(normalizeTouch({ landing: "/" }, true)).toMatchObject({ source: "direct", medium: "(none)", landing: "/" });
  });

  it("parses user agents and filters bots", () => {
    const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1";
    expect(parseUserAgent(iphone)).toEqual({ device: "mobile", browser: "Safari", os: "iOS" });
    expect(parseUserAgent("Mozilla/5.0 (Windows NT 10.0) Chrome/120 YaBrowser/24 Safari/537").browser).toBe("Yandex");
    expect(isBot("Googlebot/2.1")).toBe(true);
    expect(isBot(null)).toBe(true);
    expect(isBot(iphone)).toBe(false);
  });
});

const row = (p: Partial<SourceRow>): SourceRow => ({
  source: "google", medium: "cpc", campaign: "", content: "", term: "",
  visitors: 0, signups: 0, trained: 0, payers: 0, revenue: 0, ...p,
});

describe("analytics report math", () => {
  it("builds funnel with step and overall rates", () => {
    const steps = funnelSteps({ visitors: 1000, signedUp: 100, trained: 70, lessonPassed: 30, paid: 9 });
    expect(steps[1]).toMatchObject({ stepRate: 10, overallRate: 10, dropped: 900 });
    expect(steps[4]).toMatchObject({ stepRate: 30, overallRate: 0.9 });
    expect(biggestDrop(steps)?.key).toBe("signedUp");
  });

  it("rolls up sources by level with filters", () => {
    const rows = [
      row({ campaign: "brand", visitors: 100, signups: 20, payers: 2, revenue: 700_000 }),
      row({ campaign: "generic", visitors: 300, signups: 15, payers: 1, revenue: 349_000 }),
      row({ source: "instagram", medium: "paid_social", campaign: "reels", visitors: 500, signups: 30 }),
    ];
    const bySource = rollupSources(rows, "source");
    expect(bySource[0]).toMatchObject({ label: "google / cpc", visitors: 400, signups: 35, signupRate: 8.8, revenue: 1_049_000 });
    const campaigns = rollupSources(rows, "campaign", { source: "google", medium: "cpc" });
    expect(campaigns.map((c) => c.key)).toEqual(["brand", "generic"]);
    expect(campaigns[0].revenuePerVisitor).toBe(7000);
  });

  it("marks low demand including unseen keys", () => {
    const d = demandSplit([{ key: "bank", value: 100 }, { key: "talim", value: 5 }], ["bank", "talim", "mebel"]);
    expect(d.top.map((x) => x.key)).toEqual(["bank"]);
    expect(d.low.map((x) => x.key).sort()).toEqual(["mebel", "talim"]);
  });

  it("summarises revenue and retention", () => {
    const report = sampleReport(new Date("2026-11-25T00:00:00Z"), new Date("2026-12-25T00:00:00Z"), "first");
    const s = revenueSummary(report);
    expect(s.arr).toBe(s.mrr * 12);
    expect(s.mrrGrowth).not.toBeNull();
    const m = retentionMatrix([{ week: "2026-12-01", size: 50, weeks: [50, 25] }]);
    expect(m[0].cells.slice(0, 3)).toEqual([100, 50, null]);
  });

  it("parses ranges safely", () => {
    const now = new Date("2026-12-25T10:00:00Z");
    const r = parseRange(new URLSearchParams("range=7d"), now);
    expect(r.preset).toBe("7d");
    expect(r.to.toISOString()).toBe("2026-12-26T00:00:00.000Z");
    expect(r.from.toISOString()).toBe("2026-12-19T00:00:00.000Z");
    expect(parseRange(new URLSearchParams("range=bad"), now).preset).toBe("30d");
    expect(parseRange(new URLSearchParams("from=2026-12-01&to=2026-12-10"), now).preset).toBe("custom");
  });

  it("formats compact money", () => {
    expect(formatCompact(12_500_000)).toBe("12,5 mln");
    expect(formatCompact(950_000)).toBe("950 ming");
    expect(formatCompact(1200)).toBe("1\u00a0200");
  });

  it("validates manual payments", () => {
    const ok = buildPaymentInput({ plan: "Profi", amountUzs: "349 000", userEmail: "A@B.uz", periodStart: "2026-12-01", months: 3 });
    expect(ok).toMatchObject({ ok: true, value: { plan: "profi", amountUzs: 349000, userEmail: "a@b.uz", periodEnd: "2027-03-01", status: "paid" } });
    expect(buildPaymentInput({ plan: "profi", amountUzs: 1 })).toEqual({ ok: false, error: "payer_required" });
    expect(buildPaymentInput({ plan: "x y", amountUzs: 1, company: "A" })).toEqual({ ok: false, error: "invalid_plan" });
    expect(buildPaymentInput({ plan: "b2b", amountUzs: -5, company: "A" })).toEqual({ ok: false, error: "invalid_amount" });
  });
});

describe("admin access", () => {
  it("matches admin emails case-insensitively", () => {
    const list = adminEmails("Boss@Example.com, ops@example.com bad-email");
    expect(list.size).toBe(2);
    expect(isAdminEmail("boss@example.com", list)).toBe(true);
    expect(isAdminEmail("other@example.com", list)).toBe(false);
    expect(isAdminEmail(null, list)).toBe(false);
  });

  it("sample data is deterministic and searchable", () => {
    const a = sampleReport(new Date("2026-12-01T00:00:00Z"), new Date("2026-12-08T00:00:00Z"), "first");
    const b = sampleReport(new Date("2026-12-01T00:00:00Z"), new Date("2026-12-08T00:00:00Z"), "first");
    expect(a).toEqual(b);
    expect(a.daily).toHaveLength(7);
    expect(sampleUsers("grano", 50, 0).rows.every((u) => u.company === "Grano")).toBe(true);
  });
});
