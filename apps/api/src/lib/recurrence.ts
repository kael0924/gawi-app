// Repeat rules for tasks, bills and events, stored as RFC 5545 RRULE bodies ("FREQ=WEEKLY;BYDAY=FR").
// Dates are local calendar days, so all maths runs in UTC midnight to avoid timezone drift.
import rrule from "rrule";

const { RRule } = rrule;

export function nextOccurrence(rule: string, after: string): string | null {
  const opts = RRule.parseString(rule);
  const start = new Date(`${after}T00:00:00Z`);
  const r = new RRule({ ...opts, dtstart: start });
  const next = r.after(start, false);
  return next ? next.toISOString().slice(0, 10) : null;
}

export function isValidRule(rule: string): boolean {
  try {
    const o = RRule.parseString(rule);
    return o.freq !== undefined && !o.until && (o.count ?? 0) === 0;
  } catch {
    return false;
  }
}

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** Short human text: "Weekly on Friday", "Every 2 weeks on Monday", "Monthly". */
export function describeRule(rule: string): string {
  try {
    const o = RRule.parseString(rule);
    const n = o.interval ?? 1;
    const unit = ["year", "month", "week", "day"][o.freq ?? 3] ?? "day";
    const by = (Array.isArray(o.byweekday) ? o.byweekday : o.byweekday ? [o.byweekday] : []).map((d) =>
      typeof d === "number" ? DAYS[d] : DAYS[(d as { weekday: number }).weekday],
    );
    const base =
      n === 1 ? { year: "Yearly", month: "Monthly", week: "Weekly", day: "Daily" }[unit]! : `Every ${n} ${unit}s`;
    return by.length ? `${base} on ${by.join(", ")}` : base;
  } catch {
    return "Repeats";
  }
}
