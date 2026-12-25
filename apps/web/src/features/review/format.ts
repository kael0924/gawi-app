import { MOODS } from "@/features/diary/display";
import { pesos } from "@/features/money/display";
import { duration, num, shortDate } from "@/lib/format";

export type Kind = "number" | "duration" | "rating" | "percent" | "count" | "days" | "money" | "mood";

/** One formatter for every review and compare value, so both pages read the same. */
export function fmtMetric(kind: Kind, unit: string, v: number | null | undefined) {
  if (v === null || v === undefined) return "No data";
  switch (kind) {
    case "duration":
      return duration(v);
    case "rating":
      return `${num(v)}/10`;
    case "percent":
      return `${num(v)}%`;
    case "days":
      return `${num(v)} ${v === 1 ? "day" : "days"}`;
    case "money":
      return pesos(v);
    case "mood":
      return `${num(v)} · ${MOODS[Math.round(v) - 1] ?? ""}`;
    case "count":
      return num(v);
    default:
      return unit ? `${num(v)} ${unit}` : num(v);
  }
}

/** Signed difference in the metric's own terms: "−20 kg", "+4 points", "+30 pts". */
export function fmtChange(kind: Kind, unit: string, change: number | null) {
  if (change === null) return "";
  const sign = change > 0 ? "+" : change < 0 ? "\u2212" : "";
  const abs = Math.abs(change);
  if (kind === "percent") return `${sign}${num(abs)} pts`;
  if (kind === "rating") return `${sign}${num(abs)} ${abs === 1 ? "point" : "points"}`;
  return `${sign}${fmtMetric(kind, unit, abs)}`;
}

export const VERDICT_TEXT = { good: "Good", worse: "Worse", same: "Same", nodata: "No data" } as const;

export const monthLabel = (ym: string, year = true) =>
  new Date(`${ym}-01T00:00:00Z`).toLocaleDateString("en-US", {
    month: year ? "short" : "long",
    year: year ? "numeric" : undefined,
    timeZone: "UTC",
  });

export const rangeText = (from: string, to: string) =>
  from.slice(0, 4) === to.slice(0, 4)
    ? `${shortDate(from)} to ${shortDate(to)}, ${to.slice(0, 4)}`
    : `${shortDate(from)}, ${from.slice(0, 4)} to ${shortDate(to)}, ${to.slice(0, 4)}`;

/** Last day of a YYYY-MM month. */
export const monthEnd = (ym: string) => {
  const [y, m] = ym.split("-").map(Number) as [number, number];
  return `${ym}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`;
};
