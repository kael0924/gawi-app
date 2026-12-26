import { describe, expect, it } from "vitest";
import { addDays as add, addDays, daysBetween, localDateOf, weekStart } from "../src/lib/dates.ts";
import { levelFromXp, streakState, xpForNext, xpToReach } from "../src/lib/xp.ts";

describe("dates", () => {
  it("uses the user's timezone for the day", () => {
    // 16:30 UTC on Dec 24 is 00:30 on Dec 25 in Manila (UTC+8)
    const at = new Date("2026-12-24T16:30:00Z");
    expect(localDateOf(at, "Asia/Manila")).toBe("2026-12-25");
    expect(localDateOf(at, "UTC")).toBe("2026-12-24");
    expect(localDateOf(new Date("2026-12-24T15:59:59Z"), "Asia/Manila")).toBe("2026-12-24");
  });
  it("does date arithmetic across months and years", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(daysBetween("2026-12-30", "2027-01-02")).toHaveLength(4);
    expect(weekStart("2026-12-25")).toBe("2026-12-21"); // Friday → Monday
    expect(weekStart("2026-12-27")).toBe("2026-12-21"); // Sunday → Monday
  });
});

describe("levels and streaks", () => {
  it("matches the design's level curve", () => {
    expect(xpForNext(1)).toBe(100);
    expect(xpForNext(7)).toBe(500);
    expect(xpForNext(8)).toBe(600);
    expect(levelFromXp(0)).toEqual({ level: 1, into: 0, next: 100 });
    expect(levelFromXp(99).level).toBe(1);
    expect(levelFromXp(100)).toEqual({ level: 2, into: 0, next: 100 });
    // 100+100+100+200+300+400 = 1200 to reach level 7
    expect(levelFromXp(1540)).toEqual({ level: 7, into: 340, next: 500 });
  });
  it("counts a streak ending today or yesterday", () => {
    const days = [
      ["2026-12-23", 5],
      ["2026-12-24", 5],
      ["2026-12-25", 5],
    ] as const;
    expect(streakState(days, "2026-12-25").streak).toBe(3);
    expect(streakState(days, "2026-12-26").streak).toBe(3); // nothing yet today: streak still alive
    expect(streakState(days, "2026-12-27").streak).toBe(0);
  });
  const run = (from: string, n: number, xp = 5) => Array.from({ length: n }, (_, i) => [add(from, i), xp] as const);
  it("earns a rest day every 14 streak days and uses it on a missed day", () => {
    const days = [...run("2026-01-01", 14), ...run("2026-01-16", 3)]; // Jan 15 missed
    const s = streakState(days, "2026-01-18");
    expect(s.restUsed).toEqual(["2026-01-15"]);
    expect(s.streak).toBe(17);
    expect(s.restDays).toBe(0);
    // Without a rest day the same gap breaks it.
    expect(streakState([...run("2026-01-01", 13), ...run("2026-01-15", 3)], "2026-01-17").streak).toBe(3);
  });
  it("earns a rest day on reaching level 8 and holds at most 3", () => {
    expect(streakState([["2026-01-01", xpToReach(8)]], "2026-01-01").restDays).toBe(1);
    expect(streakState(run("2026-01-01", 70), "2026-03-11").restDays).toBe(3);
  });
});

describe("input limits", () => {
  it("only accepts real timezones and caps day ranges", async () => {
    const { safeTimeZone, daysBetween } = await import("../src/lib/dates.ts");
    expect(safeTimeZone("Asia/Tokyo")).toBe("Asia/Tokyo");
    expect(safeTimeZone("Not/AZone")).toBe("Asia/Manila");
    expect(safeTimeZone("asia/manila ")).toBe("Asia/Manila");
    expect(daysBetween("2000-01-01", "2099-01-01")).toHaveLength(400);
  });
});
