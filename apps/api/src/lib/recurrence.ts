// Repeat rules for tasks, bills and events, stored as RFC 5545 RRULE bodies ("FREQ=WEEKLY;BYDAY=FR").
// Dates are local calendar days, so all maths runs in UTC midnight to avoid timezone drift.
import * as rruleModule from "rrule";

// rrule ships CommonJS for Node (only a default export under tsx) and ESM for bundlers (named exports, used by
// the web build that serves the API on Vercel). Take RRule from whichever shape loaded.
const { RRule } = (rruleModule as typeof rruleModule & { default?: typeof rruleModule }).default ?? rruleModule;

const FREQS = new Set(["DAILY", "WEEKLY", "MONTHLY", "YEARLY"]);
const WEEKDAY = /^(MO|TU|WE|TH|FR|SA|SU)$/;

/**
 * Strict allow-list. Only the shapes the app creates are accepted (FREQ, INTERVAL 1-366, BYDAY weekdays,
 * BYMONTHDAY 1-31 or -1, BYMONTH 1-12). Anything else (BYSETPOS, BYHOUR, impossible combinations,
 * COUNT, DTSTART, extra lines) is rejected, so rrule can never be asked to search forever. UNTIL (a last day,
 * YYYYMMDD) is allowed: it only ever shortens a search.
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
      // One day or a few, e.g. "15,-1" for the 15th and the last day (twice-a-month pay).
      const days = v.split(",");
      if (days.length > 4 || new Set(days).size !== days.length || (freq !== "MONTHLY" && freq !== "YEARLY"))
        return false;
      for (const d of days) {
        const n = Number(d);
        if (!/^-?\d{1,2}$/.test(d) || !(n === -1 || (n >= 1 && n <= 31))) return false;
        // Day 29-31 in a specific short month could never happen.
        if (seen.has("BYMONTH") && n > 28) return false;
      }
    } else if (k === "UNTIL") {
      if (!/^\d{8}$/.test(v) || Number.isNaN(ms(untilDay(v)))) return false;
    } else if (k === "BYMONTH") {
      if (!/^\d{1,2}$/.test(v) || Number(v) < 1 || Number(v) > 12 || freq !== "YEARLY") return false;
    } else return false;
  }
  return true;
}

type Parsed = {
  freq: string;
  interval: number;
  byday: number[];
  bymonthday: number[];
  bymonth: number[];
  /** Last allowed day (UTC ms), or null for no end. */
  until: number | null;
};
const untilDay = (v: string) => `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}`;

/** The rule's last day ("2027-03-10"), or null when it never ends. */
export function ruleUntil(rule: string): string | null {
  const m = rule.match(/(?:^|;)UNTIL=(\d{8})(?:;|$)/);
  return m ? untilDay(m[1]!) : null;
}
/** The rule with its end replaced (or removed, with null). */
export function withUntil(rule: string, day: string | null): string {
  const base = rule
    .split(";")
    .filter((p) => !p.startsWith("UNTIL="))
    .join(";");
  return day ? `${base};UNTIL=${day.replaceAll("-", "")}` : base;
}
const WD = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];

function parse(rule: string): Parsed | null {
  if (!isValidRule(rule)) return null;
  const m = new Map(rule.split(";").map((p) => p.split("=") as [string, string]));
  const list = (k: string) => (m.get(k) ? m.get(k)!.split(",") : []);
  return {
    freq: m.get("FREQ")!,
    interval: Number(m.get("INTERVAL") ?? 1),
    byday: list("BYDAY").map((d) => WD.indexOf(d)),
    bymonthday: list("BYMONTHDAY").map(Number),
    bymonth: list("BYMONTH").map(Number),
    until: m.get("UNTIL") ? ms(untilDay(m.get("UNTIL")!)) : null,
  };
}

const DAY_MS = 86_400_000;
const ms = (d: string) => Date.parse(`${d}T00:00:00Z`);
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
/** Monday = 0 */
const weekday = (t: number) => (new Date(t).getUTCDay() + 6) % 7;
const daysIn = (y: number, m0: number) => new Date(Date.UTC(y, m0 + 1, 0)).getUTCDate();

/**
 * Dates of one repeat period (a day, week, month or year), in order. Days a month doesn't have are
 * skipped, as RFC 5545 says.
 */
function periodDates(r: Parsed, start: number, k: number): { first: number; dates: number[] } {
  const s = new Date(start);
  if (r.freq === "DAILY") {
    const t = start + k * r.interval * DAY_MS;
    return { first: t, dates: [t] };
  }
  if (r.freq === "WEEKLY") {
    const monday = start - weekday(start) * DAY_MS + k * r.interval * 7 * DAY_MS;
    const days = r.byday.length ? [...r.byday].sort() : [weekday(start)];
    return { first: monday, dates: days.map((d) => monday + d * DAY_MS) };
  }
  const monthDays = (y: number, m0: number) => {
    const n = daysIn(y, m0);
    const wanted = r.bymonthday.length ? r.bymonthday : [s.getUTCDate()];
    return [...new Set(wanted.map((d) => (d === -1 ? n : d)).filter((d) => d <= n))]
      .sort((a, b) => a - b)
      .map((d) => Date.UTC(y, m0, d));
  };
  if (r.freq === "MONTHLY") {
    const total = s.getUTCMonth() + k * r.interval;
    const y = s.getUTCFullYear() + Math.floor(total / 12);
    const m0 = ((total % 12) + 12) % 12;
    return { first: Date.UTC(y, m0, 1), dates: monthDays(y, m0) };
  }
  // YEARLY: BYMONTH, or every month when only BYMONTHDAY is given, or the start's month and day.
  const y = s.getUTCFullYear() + k * r.interval;
  const months = r.bymonth.length
    ? [...r.bymonth].sort((a, b) => a - b).map((m) => m - 1)
    : r.bymonthday.length
      ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
      : [s.getUTCMonth()];
  return { first: Date.UTC(y, 0, 1), dates: months.flatMap((m0) => monthDays(y, m0)) };
}

/** The last period that starts at least one whole period before `from`, counted exactly. */
function periodBefore(r: Parsed, s0: number, from: number) {
  if (from <= s0) return 0;
  const a = new Date(s0);
  const b = new Date(from);
  const units =
    r.freq === "DAILY"
      ? Math.floor((from - s0) / DAY_MS)
      : r.freq === "WEEKLY"
        ? Math.floor((from - (s0 - weekday(s0) * DAY_MS)) / DAY_MS / 7)
        : r.freq === "MONTHLY"
          ? (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth())
          : b.getUTCFullYear() - a.getUTCFullYear();
  return Math.max(0, Math.floor(units / r.interval) - 1);
}

/**
 * Walks repeat periods from the one just before `lo` and stops once a period starts after `hi`, so the
 * work is bounded by the range, not by how old the start is, and a rule that never matches costs nothing.
 */
function walk(r: Parsed, start: string, lo: string, hi: string, limit: number, maxPeriods: number) {
  const s0 = ms(start);
  const from = ms(lo);
  const to = Math.min(ms(hi), r.until ?? Number.POSITIVE_INFINITY);
  let k = periodBefore(r, s0, from);
  const out: string[] = [];
  for (let n = 0; n < maxPeriods && out.length < limit; n++, k++) {
    const p = periodDates(r, s0, k);
    if (p.first > to) break;
    for (const t of p.dates) if (t >= s0 && t >= from && t <= to && out.length < limit) out.push(iso(t));
  }
  return out;
}

/** The first occurrence strictly after `after`, phased from `after` itself (or null if none in ~50 years). */
export function nextOccurrence(rule: string, after: string): string | null {
  const r = parse(rule);
  if (!r) return null;
  const next = walk(r, after, iso(ms(after) + DAY_MS), iso(ms(after) + 366 * 50 * DAY_MS), 1, 3000);
  return next[0] ?? null;
}

/**
 * Occurrence dates of a rule that starts on `start`, between `from` and `to` (inclusive), at most `limit`.
 * The start date itself counts as the first occurrence, like a calendar event's first day.
 */
export function occurrencesBetween(rule: string, start: string, from: string, to: string, limit = 400): string[] {
  const r = parse(rule);
  if (!r || to < start || to < from) return [];
  const lo = from > start ? from : start;
  // The calendar asks for at most 93 days, which is at most ~100 periods of any kind.
  const out = new Set(walk(r, start, lo, to, limit, 400));
  if (start >= from && start <= to) out.add(start);
  return [...out].sort().slice(0, limit);
}

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** Short human text: "Weekly on Friday", "Every 2 weeks on Monday", "Monthly". */
export function describeRule(rule: string): string {
  const until = ruleUntil(rule);
  const base = describeBase(withUntil(rule, null));
  if (!until) return base;
  const d = new Date(`${until}T00:00:00Z`);
  return `${base}, until ${d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })}`;
}

/** The date of the nth occurrence, counting `start` as the first; null if it doesn't happen within ~50 years. */
export function nthOccurrence(rule: string, start: string, n: number): string | null {
  const far = new Date(Date.parse(`${start}T00:00:00Z`) + 366 * 50 * DAY_MS).toISOString().slice(0, 10);
  return occurrencesBetween(withUntil(rule, null), start, start, far, n)[n - 1] ?? null;
}

function describeBase(rule: string): string {
  try {
    const o = RRule.parseString(rule);
    const n = o.interval ?? 1;
    const unit = ["year", "month", "week", "day"][o.freq ?? 3] ?? "day";
    const by = (Array.isArray(o.byweekday) ? o.byweekday : o.byweekday ? [o.byweekday] : []).map((d) =>
      typeof d === "number" ? DAYS[d] : DAYS[(d as { weekday: number }).weekday],
    );
    const base =
      n === 1 ? { year: "Yearly", month: "Monthly", week: "Weekly", day: "Daily" }[unit]! : `Every ${n} ${unit}s`;
    const md = Array.isArray(o.bymonthday) ? o.bymonthday : [];
    if (unit === "month" && md.length > 1) {
      const name = (d: number) => (d === -1 ? "last day" : ordinal(d));
      return `${n === 1 ? "Twice a month" : base}: the ${md.map(name).join(" and ")}`;
    }
    return by.length ? `${base} on ${by.join(", ")}` : base;
  } catch {
    return "Repeats";
  }
}

const ordinal = (n: number) =>
  `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;
