import { MOODS } from "@gawi/validation";

export { MOODS };
export const moodName = (m: number | null | undefined) => (m ? MOODS[m - 1] : null);

/** Mood colour (a word is always shown too, so colour is never the only signal). */
export const MOOD_COLOR: Record<number, string> = {
  1: "var(--destructive)",
  2: "var(--warn)",
  3: "var(--muted-foreground)",
  4: "color-mix(in oklab, var(--ok) 60%, var(--background))",
  5: "var(--ok)",
};

/** Calendar cells for a month, Monday first: leading blanks then each date. */
export function monthCells(ym: string) {
  const [y, m] = ym.split("-").map(Number) as [number, number];
  const first = new Date(Date.UTC(y, m - 1, 1));
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lead = (first.getUTCDay() + 6) % 7;
  return [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: days }, (_, i) => `${ym}-${String(i + 1).padStart(2, "0")}`),
  ];
}

export function shiftMonth(ym: string, n: number) {
  const [y, m] = ym.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export const monthLabel = (ym: string) =>
  new Date(`${ym}-01T00:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

export const dayLabel = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });

export const shortDay = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
