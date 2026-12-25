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
    { value: `FREQ=WEEKLY;INTERVAL=2;BYDAY=${RR_DAY[wd]}`, label: `Every 2 weeks on ${DAY[wd]}` },
    { value: `FREQ=MONTHLY;BYMONTHDAY=${md}`, label: `Monthly on the ${ordinal(md)}` },
    { value: "FREQ=YEARLY", label: "Every year" },
  ];
}
const ordinal = (n: number) =>
  `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;
