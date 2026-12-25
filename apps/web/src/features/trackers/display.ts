import { duration, num } from "@/lib/format";

type T = { type: string; unit: string; goalValue: number | null; direction: string; aggregation: string };

export function formatValue(t: Pick<T, "type" | "unit">, v: number | null | undefined): { main: string; unit: string } {
  if (v === null || v === undefined) return { main: "—", unit: "" };
  if (t.type === "duration") return { main: duration(v), unit: "" };
  if (t.type === "yes_no") return { main: v > 0 ? "Done" : "Not yet", unit: "" };
  if (t.type === "rating") return { main: String(Math.round(v)), unit: "/10" };
  return { main: num(v), unit: t.unit };
}

export const fmt = (t: Pick<T, "type" | "unit">, v: number | null | undefined) => {
  const f = formatValue(t, v);
  return f.unit && f.unit !== "/10" ? `${f.main} ${f.unit}` : `${f.main}${f.unit}`;
};

export function goalText(t: T & { dailyGoal?: boolean }) {
  if (t.goalValue === null) return "No goal set";
  if (t.type === "yes_no") return "Daily habit";
  const g = fmt(t, t.goalValue);
  if (t.dailyGoal === false || t.aggregation === "latest") return `Target ${g}`;
  return t.direction === "decrease" ? `Stay under ${g}` : `Goal ${g} a day`;
}

/** 0-100 progress toward a daily goal, or null when there is no daily goal. */
export function pct(t: T & { dailyGoal?: boolean }, v: number | null) {
  if (!t.dailyGoal || t.goalValue === null || t.direction === "decrease") return null;
  return Math.min(100, Math.round(((v ?? 0) / t.goalValue) * 100));
}

export const GROUPS = [
  { key: "health", label: "Health" },
  { key: "habit", label: "Habits" },
  { key: "skill", label: "Skills" },
  { key: "custom", label: "Custom" },
] as const;

export const COLOR: Record<string, string> = {
  water: "var(--color-water)",
  sleep: "var(--color-sleep)",
  habit: "var(--color-habit)",
  task: "var(--color-task)",
  food: "var(--color-food)",
  money: "var(--color-money)",
  streak: "var(--color-streak)",
};
export const colorOf = (c: string) => COLOR[c] ?? COLOR.task!;
