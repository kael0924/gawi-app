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
