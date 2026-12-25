import { addDaysLocal } from "@/lib/format";

export type CalView = "month" | "week" | "agenda";
export const VIEWS: { value: CalView; label: string }[] = [
  { value: "month", label: "Month" },
  { value: "week", label: "Week" },
  { value: "agenda", label: "Agenda" },
];
export const AGENDA_DAYS = 60;
export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const utc = (d: string) => new Date(`${d}T00:00:00Z`);
/** Weeks start on Monday, like the diary calendar. */
export const mondayOf = (d: string) => addDaysLocal(d, -((utc(d).getUTCDay() + 6) % 7));
export const firstOfMonth = (d: string) => `${d.slice(0, 7)}-01`;
export const days = (from: string, n: number) => Array.from({ length: n }, (_, i) => addDaysLocal(from, i));

export function shiftMonth(d: string, n: number) {
  const x = utc(firstOfMonth(d));
  x.setUTCMonth(x.getUTCMonth() + n);
  return x.toISOString().slice(0, 10);
}

/** The date range each view asks the server for. */
export function rangeOf(view: CalView, date: string) {
  if (view === "month") {
    const from = mondayOf(firstOfMonth(date));
    return { from, to: addDaysLocal(from, 41) };
  }
  if (view === "week") {
    const from = mondayOf(date);
    return { from, to: addDaysLocal(from, 6) };
  }
  return { from: date, to: addDaysLocal(date, AGENDA_DAYS - 1) };
}

export function step(view: CalView, date: string, dir: 1 | -1) {
  if (view === "month") return shiftMonth(date, dir);
  return addDaysLocal(date, dir * (view === "week" ? 7 : 30));
}

const fmt = (d: string, o: Intl.DateTimeFormatOptions) => utc(d).toLocaleDateString("en-US", { ...o, timeZone: "UTC" });
export function titleOf(view: CalView, date: string) {
  if (view === "month") return fmt(date, { month: "long", year: "numeric" });
  if (view === "week") {
    const a = mondayOf(date);
    const b = addDaysLocal(a, 6);
    const sameMonth = a.slice(0, 7) === b.slice(0, 7);
    return `${fmt(a, { month: "short", day: "numeric" })} – ${fmt(b, sameMonth ? { day: "numeric" } : { month: "short", day: "numeric" })}, ${b.slice(0, 4)}`;
  }
  return `From ${fmt(date, { month: "short", day: "numeric", year: "numeric" })}`;
}

export const dayHeading = (d: string, today: string) => {
  const label = fmt(d, { weekday: "short", month: "short", day: "numeric" });
  if (d === today) return `Today · ${label}`;
  if (d === addDaysLocal(today, 1)) return `Tomorrow · ${label}`;
  return label;
};

export const minutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number) as [number, number];
  return h * 60 + m;
};
