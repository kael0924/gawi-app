import { describe, expect, it } from "vitest";
import { addDays, daysBetween, localDateOf, weekStart } from "../src/lib/dates.ts";
import { levelFromXp, streakFromDays, xpForNext } from "../src/lib/xp.ts";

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
    const days = new Set(["2026-12-23", "2026-12-24", "2026-12-25"]);
    expect(streakFromDays(days, "2026-12-25")).toBe(3);
    expect(streakFromDays(days, "2026-12-26")).toBe(3); // nothing yet today: streak still alive
    expect(streakFromDays(days, "2026-12-27")).toBe(0);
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
