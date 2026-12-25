// Calendar-day helpers. A "local date" is YYYY-MM-DD in the user's timezone (PLAN §5).
const fmtCache = new Map<string, Intl.DateTimeFormat>();

export function localDateOf(at: Date, timeZone: string): string {
  // Callers pass zones through safeTimeZone, so this cache holds at most the ~400 real zones.
  let f = fmtCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
    fmtCache.set(timeZone, f);
  }
  return f.format(at);
}

export const todayIn = (timeZone: string, now = new Date()) => localDateOf(now, timeZone);

/** Pure date-string arithmetic (no timezone involved). */
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** 0 = Sunday … 6 = Saturday */
export const weekdayOf = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();

/** Inclusive list of days. Capped so a bad range can't produce a huge array. */
export function daysBetween(from: string, to: string, max = 400): string[] {
  const out: string[] = [];
  for (let d = from; d <= to && out.length < max; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Monday-based week key, used for weekly schedules. */
export function weekStart(day: string): string {
  const wd = weekdayOf(day);
  return addDays(day, wd === 0 ? -6 : 1 - wd);
}

const ZONES = new Set([...Intl.supportedValuesOf("timeZone"), "UTC"]);
export const isTimeZone = (tz: string) => ZONES.has(tz);
/** Only real IANA zones are used (and cached); anything else falls back to Manila. */
export const safeTimeZone = (tz: string | null | undefined) => (tz && ZONES.has(tz) ? tz : "Asia/Manila");
