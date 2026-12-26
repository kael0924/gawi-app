import { describe, expect, it } from "vitest";
import { describeRule, isValidRule, nextOccurrence } from "../src/lib/recurrence.ts";

describe("recurrence", () => {
  it("finds the next day after a due date", () => {
    expect(nextOccurrence("FREQ=DAILY", "2026-12-31")).toBe("2027-01-01");
    expect(nextOccurrence("FREQ=WEEKLY", "2026-12-25")).toBe("2027-01-01");
    expect(nextOccurrence("FREQ=WEEKLY;INTERVAL=2;BYDAY=MO", "2026-12-28")).toBe("2027-01-11");
    expect(nextOccurrence("FREQ=MONTHLY", "2026-12-28")).toBe("2027-01-28");
    expect(nextOccurrence("FREQ=MONTHLY;BYMONTHDAY=5", "2026-12-25")).toBe("2027-01-05");
    expect(nextOccurrence("FREQ=YEARLY", "2026-02-14")).toBe("2027-02-14");
  });
  it("describes and validates rules", () => {
    expect(describeRule("FREQ=WEEKLY;BYDAY=FR")).toBe("Weekly on Friday");
    expect(describeRule("FREQ=WEEKLY;INTERVAL=2;BYDAY=MO")).toBe("Every 2 weeks on Monday");
    expect(describeRule("FREQ=MONTHLY")).toBe("Monthly");
    expect(isValidRule("FREQ=DAILY")).toBe(true);
    expect(isValidRule("nonsense")).toBe(false);
    expect(isValidRule("FREQ=DAILY;COUNT=3")).toBe(false);
  });
});

describe("recurrence allow-list", () => {
  it("rejects rules that could make rrule search forever", () => {
    for (const bad of [
      "FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=30",
      "FREQ=DAILY;BYHOUR=25",
      "FREQ=MONTHLY;BYSETPOS=5;BYDAY=MO",
      "FREQ=WEEKLY;INTERVAL=0",
      "FREQ=WEEKLY;INTERVAL=100000",
      "FREQ=DAILY;UNTIL=2027-01-01",
      "FREQ=DAILY;UNTIL=20271341",
      "FREQ=DAILY\nDTSTART:19000101",
      "FREQ=DAILY;BYDAY=MO",
      "FREQ=DAILY;FREQ=WEEKLY",
      "FREQ=SECONDLY",
    ])
      expect(isValidRule(bad), bad).toBe(false);
    expect(nextOccurrence("FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=30", "2026-01-01")).toBeNull();
  });
  it("allows a few days of the month but not junk", () => {
    expect(isValidRule("FREQ=MONTHLY;BYMONTHDAY=15,-1")).toBe(true);
    expect(isValidRule("FREQ=MONTHLY;BYMONTHDAY=15,15")).toBe(false);
    expect(isValidRule("FREQ=MONTHLY;BYMONTHDAY=1,2,3,4,5")).toBe(false);
    expect(isValidRule("FREQ=WEEKLY;BYMONTHDAY=15,-1")).toBe(false);
    expect(nextOccurrence("FREQ=MONTHLY;BYMONTHDAY=15,-1", "2027-02-15")).toBe("2027-02-28");
  });
  it("accepts every rule the app creates", () => {
    for (const ok of [
      "FREQ=DAILY",
      "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR",
      "FREQ=WEEKLY;INTERVAL=2;BYDAY=FR",
      "FREQ=MONTHLY;BYMONTHDAY=31",
      "FREQ=MONTHLY;BYMONTHDAY=-1",
      "FREQ=YEARLY",
      "FREQ=MONTHLY;INTERVAL=3",
    ])
      expect(isValidRule(ok), ok).toBe(true);
  });
});
