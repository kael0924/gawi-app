import { parseQuickAdd } from "@gawi/validation";
import { describe, expect, it } from "vitest";

const T = "2026-12-25"; // Friday

describe("quick add", () => {
  it("pulls out date, time, priority, list and repeat", () => {
    expect(parseQuickAdd("Pay Meralco tomorrow 5pm p1 #bills every month", T)).toEqual({
      title: "Pay Meralco",
      dueDate: "2026-12-26",
      dueTime: "17:00",
      priority: 1,
      list: "bills",
      recurrence: "FREQ=MONTHLY",
    });
  });
  it("understands weekdays, month days and relative dates", () => {
    expect(parseQuickAdd("Call Tita Baby monday", T).dueDate).toBe("2026-12-28");
    expect(parseQuickAdd("Standup friday", T).dueDate).toBe("2027-01-01"); // today is Friday → next one
    expect(parseQuickAdd("Dentist dec 28 9:30am", T)).toMatchObject({ dueDate: "2026-12-28", dueTime: "09:30" });
    expect(parseQuickAdd("Renew passport jan 5", T).dueDate).toBe("2027-01-05");
    expect(parseQuickAdd("Follow up in 3 days", T).dueDate).toBe("2026-12-28");
    expect(parseQuickAdd("Groceries bukas", T).dueDate).toBe("2026-12-26");
  });
  it("handles repeats on weekdays and intervals", () => {
    expect(parseQuickAdd("Water the plants every friday", T)).toMatchObject({
      recurrence: "FREQ=WEEKLY;BYDAY=FR",
      dueDate: T,
      title: "Water the plants",
    });
    expect(parseQuickAdd("Recycling every 2 weeks", T)).toMatchObject({
      recurrence: "FREQ=WEEKLY;INTERVAL=2",
      dueDate: T,
    });
  });
  it("leaves plain text alone", () => {
    expect(parseQuickAdd("Buy a monitor", T)).toMatchObject({
      title: "Buy a monitor",
      dueDate: null,
      priority: 0,
      list: null,
    });
    expect(parseQuickAdd("Read chapter 12", T).dueDate).toBeNull();
  });
});
