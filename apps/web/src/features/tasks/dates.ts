import { shortDate } from "@/lib/format";

export const addDays = (d: string, n: number) => {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};

export function dueLabel(due: string | null, today: string) {
  if (!due) return null;
  if (due === today) return { text: "Today", tone: "today" as const };
  if (due === addDays(today, 1)) return { text: "Tomorrow", tone: "soon" as const };
  if (due === addDays(today, -1)) return { text: "Yesterday", tone: "late" as const };
  if (due < today) return { text: shortDate(due), tone: "late" as const };
  if (due <= addDays(today, 6))
    return {
      text: new Date(`${due}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" }),
      tone: "soon" as const,
    };
  return { text: shortDate(due), tone: "later" as const };
}

export const time12 = (hhmm: string | null) => {
  if (!hhmm) return null;
  const [h, m] = hhmm.split(":").map(Number) as [number, number];
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

export const PRIORITY = [
  { value: 0, label: "No priority" },
  { value: 1, label: "High" },
  { value: 2, label: "Medium" },
  { value: 3, label: "Low" },
] as const;

/** Twice a month on the 15th and the last day, the usual Philippine payday (also fits bills on those days). */
export const TWICE_MONTHLY = "FREQ=MONTHLY;BYMONTHDAY=15,-1";
const lastOfMonth = (y: number, m0: number) => new Date(Date.UTC(y, m0 + 1, 0)).getUTCDate();
/** The first 15th or last day of a month on or after `d`. */
export function nextTwiceMonthly(d: string) {
  const x = new Date(`${d}T00:00:00Z`);
  const y = x.getUTCFullYear();
  const m0 = x.getUTCMonth();
  const day = x.getUTCDate();
  const last = lastOfMonth(y, m0);
  const pick = day <= 15 ? 15 : last;
  return new Date(Date.UTC(y, m0, pick)).toISOString().slice(0, 10);
}
export const isTwiceMonthlyDay = (d: string) => nextTwiceMonthly(d) === d;

const RR_DAY = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
const DAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** Repeat choices, phrased against the task's due date. */
export function repeatOptions(due: string | null) {
  const d = new Date(`${due ?? "2026-01-05"}T00:00:00Z`);
  const wd = d.getUTCDay();
  const md = d.getUTCDate();
  return [
    { value: "none", label: "Doesn't repeat" },
    { value: "FREQ=DAILY", label: "Every day" },
    { value: "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR", label: "Every weekday" },
    { value: `FREQ=WEEKLY;BYDAY=${RR_DAY[wd]}`, label: `Weekly on ${DAY[wd]}` },
    // Counted from the picked date, not from a fixed calendar week: Jan 8, Jan 22, Feb 5…
    {
      value: `FREQ=WEEKLY;INTERVAL=2;BYDAY=${RR_DAY[wd]}`,
      label: due ? `Every 2 weeks from ${shortDate(due)}` : `Every 2 weeks on ${DAY[wd]}`,
    },
    { value: `FREQ=MONTHLY;BYMONTHDAY=${md}`, label: `Monthly on the ${ordinal(md)}` },
    { value: TWICE_MONTHLY, label: "Twice a month: the 15th and last day" },
    { value: "FREQ=YEARLY", label: "Every year" },
  ];
}
/**
 * The same kind of repeat for a new date, so moving the date doesn't leave the rule on the old weekday or day of
 * the month. A rule that isn't one of the presets is kept as it is.
 */
export function rebaseRepeat(rule: string, from: string | null, to: string | null) {
  if (rule === "none" || !to || from === to) return rule;
  const i = repeatOptions(from).findIndex((r) => r.value === rule);
  return i < 0 ? rule : repeatOptions(to)[i]!.value;
}

/** The first few dates of a preset repeat, for a "Next: …" hint under the picker. */
export function repeatPreview(rule: string, start: string | null, n = 3) {
  if (rule === "none" || !start) return [];
  if (rule === TWICE_MONTHLY) {
    const out: string[] = [];
    let d = nextTwiceMonthly(start);
    while (out.length < n) {
      out.push(shortDate(d));
      d = nextTwiceMonthly(addDays(d, 1));
    }
    return out;
  }
  const step: Record<string, (d: Date, k: number) => void> = {
    "FREQ=DAILY": (d, k) => d.setUTCDate(d.getUTCDate() + k),
    "FREQ=YEARLY": (d, k) => d.setUTCFullYear(d.getUTCFullYear() + k),
  };
  const kind = rule.startsWith("FREQ=WEEKLY;INTERVAL=2")
    ? (d: Date, k: number) => d.setUTCDate(d.getUTCDate() + 14 * k)
    : rule.startsWith("FREQ=WEEKLY;BYDAY=") && !rule.includes(",")
      ? (d: Date, k: number) => d.setUTCDate(d.getUTCDate() + 7 * k)
      : rule.startsWith("FREQ=MONTHLY")
        ? (d: Date, k: number) => d.setUTCMonth(d.getUTCMonth() + k)
        : step[rule];
  if (!kind) return [];
  return Array.from({ length: n }, (_, k) => {
    const d = new Date(`${start}T00:00:00Z`);
    kind(d, k);
    return shortDate(d.toISOString().slice(0, 10));
  });
}

const ordinal = (n: number) =>
  `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;
