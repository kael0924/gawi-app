// Repeat rules for tasks, bills and events, stored as RFC 5545 RRULE bodies ("FREQ=WEEKLY;BYDAY=FR").
// Dates are local calendar days, so all maths runs in UTC midnight to avoid timezone drift.
import rrule from "rrule";

const { RRule } = rrule;

const FREQS = new Set(["DAILY", "WEEKLY", "MONTHLY", "YEARLY"]);
const WEEKDAY = /^(MO|TU|WE|TH|FR|SA|SU)$/;

/**
 * Strict allow-list. Only the shapes the app creates are accepted (FREQ, INTERVAL 1-366, BYDAY weekdays,
 * BYMONTHDAY 1-31 or -1, BYMONTH 1-12). Anything else (BYSETPOS, BYHOUR, impossible combinations,
 * COUNT/UNTIL, DTSTART, extra lines) is rejected, so rrule can never be asked to search forever.
 */
export function isValidRule(rule: string): boolean {
  if (rule.length > 120 || /[\r\n]/.test(rule)) return false;
  const parts = rule.split(";");
  const seen = new Map<string, string>();
  for (const part of parts) {
    const [k, v, extra] = part.split("=");
    if (!k || v === undefined || extra !== undefined || seen.has(k)) return false;
    seen.set(k, v);
  }
  const freq = seen.get("FREQ");
  if (!freq || !FREQS.has(freq)) return false;
  for (const [k, v] of seen) {
    if (k === "FREQ") continue;
    if (k === "INTERVAL") {
      if (!/^\d{1,3}$/.test(v) || Number(v) < 1 || Number(v) > 366) return false;
    } else if (k === "BYDAY") {
      const days = v.split(",");
      if (freq !== "WEEKLY" || days.length > 7 || !days.every((d) => WEEKDAY.test(d))) return false;
    } else if (k === "BYMONTHDAY") {
      const n = Number(v);
      if (!/^-?\d{1,2}$/.test(v) || !(n === -1 || (n >= 1 && n <= 31)) || (freq !== "MONTHLY" && freq !== "YEARLY"))
        return false;
      // Day 29-31 in a specific short month could never happen.
      if (seen.has("BYMONTH") && n > 28) return false;
    } else if (k === "BYMONTH") {
      if (!/^\d{1,2}$/.test(v) || Number(v) < 1 || Number(v) > 12 || freq !== "YEARLY") return false;
    } else return false;
  }
  return true;
}

export function nextOccurrence(rule: string, after: string): string | null {
  // Re-checked here too, so a rule stored before this check existed can't stall the server.
  if (!isValidRule(rule)) return null;
  const opts = RRule.parseString(rule);
  const start = new Date(`${after}T00:00:00Z`);
  const r = new RRule({ ...opts, dtstart: start });
  const next = r.after(start, false);
  return next ? next.toISOString().slice(0, 10) : null;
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

/**
 * Occurrence dates of a rule that starts on `start`, between `from` and `to` (inclusive), at most `limit`.
 * The start date itself counts as the first occurrence, like a calendar event's first day.
 */
export function occurrencesBetween(rule: string, start: string, from: string, to: string, limit = 400): string[] {
  if (!isValidRule(rule) || to < start) return [];
  const opts = RRule.parseString(rule);
  const r = new RRule({ ...opts, dtstart: new Date(`${start}T00:00:00Z`) });
  const lo = from > start ? from : start;
  const out = new Set<string>();
  if (start >= from && start <= to) out.add(start);
  for (const d of r.between(new Date(`${lo}T00:00:00Z`), new Date(`${to}T00:00:00Z`), true, (_d, i) => i < limit))
    out.add(d.toISOString().slice(0, 10));
  return [...out].sort().slice(0, limit);
}
