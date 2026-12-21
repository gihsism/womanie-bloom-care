import { describe, it, expect, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { differenceInDays, format, subDays } from "date-fns";
import { useCyclePrediction, type PeriodRecord } from "./useCyclePrediction";
import type { UserHealthContext } from "./useUserHealthContext";

// Exercises the core prediction hook end-to-end (tier selection, averages,
// confidence, and the ovulation/fertile-window offsets). The exported
// helpers are covered separately in useCyclePrediction.test.ts.

const rec = (start: string, end: string | null = null): PeriodRecord => ({
  period_start_date: start,
  period_end_date: end,
  cycle_length: 28, // stored value is ignored; the hook derives from dates
});

function predict(input: Parameters<typeof useCyclePrediction>[0]) {
  return renderHook(() => useCyclePrediction(input)).result.current;
}

describe("useCyclePrediction (core hook)", () => {
  it("tier 1: no data falls back to population averages", () => {
    const p = predict({ periodRecords: [], daySignals: {} });
    expect(p.tier).toBe(1);
    expect(p.averageCycleLength).toBe(28); // the app-wide 28-day default (was round(28.5) = 29)
    expect(p.averagePeriodLength).toBe(5);
    expect(p.confidenceLevel).toBe("low");
    expect(p.cyclesLogged).toBe(0);
  });

  it("tier 2: onboarding estimates with no logged cycles", () => {
    const p = predict({
      periodRecords: [],
      daySignals: {},
      onboardingEstimates: { cycleLength: 30, periodLength: 6 },
    });
    expect(p.tier).toBe(2);
    expect(p.averageCycleLength).toBe(30);
    expect(p.averagePeriodLength).toBe(6);
  });

  it("tier 3: one or two logged cycles (fewer than 3 valid)", () => {
    const p = predict({
      periodRecords: [rec("2026-02-01"), rec("2026-01-04")], // one 28-day cycle
      daySignals: {},
    });
    expect(p.tier).toBe(3);
    expect(p.averageCycleLength).toBe(28);
    expect(p.cyclesLogged).toBe(2);
  });

  it("tier 4: three or more valid cycles use the personal pattern", () => {
    const p = predict({
      periodRecords: [
        rec("2026-03-26"),
        rec("2026-02-26"),
        rec("2026-01-29"),
        rec("2026-01-01"),
      ], // three ~28-day cycles
      daySignals: {},
    });
    expect(p.tier).toBe(4);
    expect(p.averageCycleLength).toBe(28);
  });

  it("excludes an implausible cycle length from the average", () => {
    // A huge gap (200 days) is outside MIN/MAX_VALID_CYCLE and must be dropped.
    const p = predict({
      periodRecords: [rec("2026-06-01"), rec("2026-05-04"), rec("2025-10-01")],
      daySignals: {},
    });
    expect(p.excludedCycles).toBeGreaterThanOrEqual(1);
  });

  it("manual override wins over derived averages", () => {
    const p = predict({
      periodRecords: [rec("2026-02-01"), rec("2026-01-04")],
      daySignals: {},
      manualOverrides: { cycleLength: 40 },
    });
    expect(p.averageCycleLength).toBe(40);
  });

  it("places ovulation 14 days before the predicted period and frames the fertile window", () => {
    const p = predict({ periodRecords: [], daySignals: {} });
    expect(differenceInDays(p.predictedPeriodStart, p.predictedOvulationDate)).toBe(14);
    // Fertile window: ovulation - 5 .. ovulation + 1.
    expect(differenceInDays(p.predictedOvulationDate, p.fertileWindowStart)).toBe(5);
    expect(differenceInDays(p.fertileWindowEnd, p.predictedOvulationDate)).toBe(1);
  });
});

// Minimal health-context builder; all flags null / no labs unless overridden.
function hc(over: Partial<UserHealthContext>): UserHealthContext {
  return {
    loaded: true,
    age: null,
    ageBracket: null,
    amhAssessment: null,
    labs: {},
    tshOutOfRange: null,
    highFsh: null,
    menopausalFsh: null,
    pcosLhFshPattern: null,
    highProlactin: null,
    highTestosterone: null,
    ...over,
  } as unknown as UserHealthContext;
}
const lab = (value: number) => ({ value }) as UserHealthContext["labs"]["tsh"];

const fourCycles: PeriodRecord[] = [
  rec("2026-03-26"),
  rec("2026-02-26"),
  rec("2026-01-29"),
  rec("2026-01-01"),
];

describe("useCyclePrediction — lab-driven caveats", () => {
  it("adds no risk factors and does not age-adjust without a health context", () => {
    const p = predict({ periodRecords: [], daySignals: {} });
    expect(p.riskFactors).toEqual([]);
    expect(p.ageAdjusted).toBe(false);
  });

  it("flags out-of-range TSH and widens the confidence window", () => {
    const p = predict({
      periodRecords: [],
      daySignals: {},
      healthContext: hc({ tshOutOfRange: true, labs: { tsh: lab(5.2) } }),
    });
    expect(p.riskFactors.some((r) => /TSH 5\.2 mIU\/L is outside/.test(r))).toBe(true);
    expect(p.confidenceWindow).toBeGreaterThan(1); // widened past the regular baseline
  });

  it("uses the menopausal-FSH message when FSH is in the menopausal range", () => {
    const p = predict({
      periodRecords: [],
      daySignals: {},
      healthContext: hc({ menopausalFsh: true, highFsh: true, labs: { fsh: lab(30) } }),
    });
    expect(p.riskFactors.some((r) => /menopausal range/.test(r))).toBe(true);
    expect(p.riskFactors.some((r) => /above 10/.test(r))).toBe(false); // not both messages
  });

  it("flags the PCOS LH/FSH pattern", () => {
    const p = predict({
      periodRecords: [],
      daySignals: {},
      healthContext: hc({ pcosLhFshPattern: true }),
    });
    expect(p.riskFactors.some((r) => /PCOS pattern/.test(r))).toBe(true);
  });

  it("age-adjusts and adds a perimenopausal caveat at 40+ with enough cycles", () => {
    const p = predict({
      periodRecords: fourCycles,
      daySignals: {},
      healthContext: hc({ age: 45 }),
    });
    expect(p.ageAdjusted).toBe(true);
    expect(p.riskFactors.some((r) => /^In your 40s cycles often vary more/.test(r))).toBe(true);
  });
});

describe("useCyclePrediction — personal ovulation", () => {
  const ymd = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
  const back = (n: number) => { const t = new Date(); return ymd(new Date(t.getFullYear(), t.getMonth(), t.getDate() - n)); };
  const sig = (notes: string) => ({ date: "", symptoms: [], intercourse: [], mood: [], discharge: "none", notes });

  it("learns a 12-day luteal phase and predicts the period from this cycle's LH surge", () => {
    // Three past 28-day cycles, each with a positive LH on cycle day 16 (ovulation day 17 → luteal 12),
    // and the current cycle (day 19 today) with a positive LH on day 16.
    const starts = [back(18 + 84), back(18 + 56), back(18 + 28), back(18)];
    const daySignals: Record<string, ReturnType<typeof sig>> = {};
    for (const s of starts) {
      const [y, m, d] = s.split("-").map(Number);
      daySignals[ymd(new Date(y, m - 1, d + 15))] = sig("LH test: positive");
    }
    const p = predict({ periodRecords: starts.map(s => rec(s)), daySignals });
    expect(p.lutealSource).toBe("personal");
    expect(p.lutealLength).toBe(12);
    expect(p.learnedCycles).toHaveLength(3);
    expect(p.currentOvulation?.method).toBe("lh");
    // ovulation = cycle day 17 = 2 days ago; next period = +12 → 10 days from now
    const t = new Date(); t.setHours(0, 0, 0, 0);
    expect(differenceInDays(p.predictedPeriodStart, t)).toBe(10);
    expect(p.confidenceWindow).toBe(1);
  });

  it("without ovulation signs keeps the 14-day default", () => {
    const p = predict({ periodRecords: [rec(back(40)), rec(back(12))], daySignals: {} });
    expect(p.lutealSource).toBe("default");
    expect(differenceInDays(p.predictedPeriodStart, p.predictedOvulationDate)).toBe(14);
  });

  it("counts cycles, not periods: 4 periods = 3 cycles", () => {
    const p = predict({
      periodRecords: [rec("2026-03-26"), rec("2026-02-26"), rec("2026-01-29"), rec("2026-01-01")],
      daySignals: {},
    });
    expect(p.cyclesLogged).toBe(4);
    expect(p.cyclesCounted).toBe(3);
    expect(p.dataQualityMessage).toContain("Based on 3 cycles");
  });

  it("a gap with a pregnancy in it is not a cycle and not a logging error", () => {
    // Same rule as "Your cycle, explained": a birth on 2026-03-01 covers
    // the pregnancy before it and 8 weeks after, so none of these gaps count.
    const p = predict({
      periodRecords: [rec("2026-08-12"), rec("2026-07-15"), rec("2026-06-17"), rec("2025-04-01")],
      daySignals: {},
      breaks: [{ start: "2025-05-25", end: "2026-04-26" }],
    });
    expect(p.cyclesCounted).toBe(2);
    expect(p.excludedCycles).toBe(0);
    expect(p.tier).toBe(3);
    expect(p.dataQualityMessage).toContain("Based on 2 tracked cycles");
  });

  it("several periods but no countable cycle: says periods, not cycles", () => {
    const p = predict({
      periodRecords: [rec("2026-06-01"), rec("2026-01-01")], // 151-day gap
      daySignals: {},
    });
    expect(p.cyclesCounted).toBe(0);
    expect(p.dataQualityMessage).toContain("Based on 2 logged periods");
  });

  it("days late counts from the expected start, not from the end of the last period", () => {
    const iso = (n: number) => format(subDays(new Date(), n), "yyyy-MM-dd");
    // Three 28-day cycles; the last period started 51 days ago and lasted 5 days.
    const p = predict({
      periodRecords: [rec(iso(51), iso(47)), rec(iso(79), iso(75)), rec(iso(107), iso(103)), rec(iso(135), iso(131))],
      daySignals: {},
    });
    expect(p.currentCycleAnomaly).toBe(true);
    expect(p.anomalyMessage).toContain("Your period is 23 days late");
  });
});

describe("useCyclePrediction: the due day itself", () => {
  const regular = [rec("2026-11-04"), rec("2026-10-07", "2026-10-11"), rec("2026-09-09", "2026-09-13"), rec("2026-08-12", "2026-08-16")];

  it("keeps today as the predicted start on the due day (does not roll a cycle ahead)", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(2026, 11, 2, 4, 15)); // 2 Dec, 04:15 local
      const p = predict({ periodRecords: regular, daySignals: {} });
      expect(format(p.predictedPeriodStart, "yyyy-MM-dd")).toBe("2026-12-02");
    } finally {
      vi.useRealTimers();
    }
  });

  it("moves on to the next cycle the day after", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(2026, 11, 3, 0, 5));
      const p = predict({ periodRecords: regular, daySignals: {} });
      expect(format(p.predictedPeriodStart, "yyyy-MM-dd")).toBe("2026-12-30");
    } finally {
      vi.useRealTimers();
    }
  });
});
