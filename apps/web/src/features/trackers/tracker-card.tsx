"use client";
import { Check, Flame } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { num, weekdayLetter } from "@/lib/format";
import { cn } from "@/lib/utils";
import { type TrackerCard as T, useAddEntry, useDeleteEntry } from "./api";
import { colorOf, fmt, formatValue, goalText, pct } from "./display";

export function TrackerCard({ ws, t, onLog }: { ws: string; t: T; onLog: (t: T) => void }) {
  const add = useAddEntry(ws);
  const del = useDeleteEntry(ws);
  const color = colorOf(t.color);
  const isHabit = t.type === "yes_no";
  const isSkill = t.type === "rating";
  const shown = t.aggregation === "latest" && !isHabit ? (t.today ?? t.latest?.value ?? null) : t.today;
  const v = formatValue(t, shown);
  const p = pct(t, t.today);
  const max = Math.max(1, t.goalValue ?? 0, ...t.week.map((d) => d.value ?? 0));
  // Weight, ratings and other "latest value" trackers read as a level over time, so they get a line, not daily bars.
  const asLine = t.aggregation === "latest" && !isHabit;
  // A streak means something for daily goals, habits and practice; not for a weigh-in.
  const showStreak = t.streak > 0 && (isHabit || isSkill || t.dailyGoal);
  const busy = add.isPending || del.isPending;
  // Optimistic: the box flips at once and settles when the list refetches.
  const habitDone = add.isPending ? true : del.isPending ? false : !!t.today;

  const toggleHabit = (checked: boolean) => {
    if (checked) add.mutate({ id: t.id, name: t.name, value: 1 });
    else for (const id of t.todayEntryIds) del.mutate(id);
  };

  return (
    <Card className="flex min-w-0 flex-col gap-3 p-4" style={{ "--c": color } as React.CSSProperties}>
      <div className="flex items-center justify-between gap-2">
        <Link
          href={`/trackers/${t.id}`}
          className="inline-flex min-w-0 items-center gap-2 font-medium text-sm underline-offset-4 hover:underline"
        >
          <span className="size-2 shrink-0 rounded-full bg-[var(--c)]" />
          <span className="truncate">{t.name}</span>
        </Link>
        {showStreak && (
          <span
            className="inline-flex items-center gap-1 text-muted-foreground text-xs"
            title={`${t.streak} ${t.schedule === "weekly" ? "week" : "day"} streak`}
          >
            <Flame className="size-3.5 text-streak" />
            <span className="tabular-nums">{t.streak}</span>
          </span>
        )}
      </div>

      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <div className="whitespace-nowrap font-semibold text-[26px] leading-tight tracking-tight">
            {isHabit ? (habitDone ? "Done" : "Not yet") : v.main}
            {v.unit && !isHabit && (
              <small className="ml-1 font-normal text-muted-foreground text-sm tracking-normal">{v.unit}</small>
            )}
          </div>
          <div className="mt-1 text-muted-foreground text-xs">
            {t.aggregation === "latest" && !isHabit && t.today === null && t.latest ? "Last logged · " : ""}
            {goalText(t)}
          </div>
        </div>
        <div className="grid shrink-0 gap-1" aria-hidden>
          {asLine ? (
            <WeekLine week={t.week} />
          ) : (
            <div className="flex h-[34px] items-end gap-1">
              {t.week.map((d) => (
                <i
                  key={d.date}
                  className={cn(
                    "block w-[9px] rounded-[2px]",
                    d.met ? "bg-[var(--c)]" : "bg-[color-mix(in_oklab,var(--c)_35%,var(--muted))]",
                  )}
                  style={{ height: `${d.value === null ? 8 : Math.max(12, Math.round((d.value / max) * 100))}%` }}
                />
              ))}
            </div>
          )}
          <div className="flex gap-1 text-[10px] text-muted-foreground leading-none">
            {t.week.map((d, i) => (
              <span
                key={d.date}
                title={new Date(`${d.date}T00:00:00Z`).toLocaleDateString("en-US", {
                  weekday: "long",
                  timeZone: "UTC",
                })}
                className={cn("w-[9px] text-center", i === 6 && "font-semibold text-foreground")}
              >
                {weekdayLetter(d.date)}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Same parts in the same order on every card, so a row of cards lines up. */}
      {p !== null ? (
        <Progress value={p} className="h-1.5 [&>div]:bg-[var(--c)]" aria-label={`${p}% of daily goal`} />
      ) : (
        <div className="h-1.5" aria-hidden />
      )}

      <div className="mt-auto grid gap-2">
        {isHabit ? (
          <div className="inline-flex items-center gap-2 text-sm">
            <Checkbox
              id={`done-${t.id}`}
              checked={!!t.today}
              onCheckedChange={(c) => toggleHabit(c === true)}
              disabled={busy}
            />
            <label htmlFor={`done-${t.id}`} className="cursor-pointer">
              Done today
            </label>
          </div>
        ) : (
          <span className="min-h-4 text-muted-foreground text-xs">
            {t.goalMet ? (
              <span className="inline-flex items-center gap-1 text-ok">
                <Check className="size-3.5" /> Goal met
              </span>
            ) : isSkill && t.latest ? (
              `Rated ${t.latest.value}/10`
            ) : t.dailyGoal && t.goalValue !== null && t.direction === "increase" ? (
              `${fmt(t, Math.max(0, t.goalValue - (t.today ?? 0)))} to go`
            ) : (
              ""
            )}
          </span>
        )}
        {!isHabit && (
          <div className="flex flex-wrap gap-1.5">
            {t.quickAdd.map((q) => (
              <Button
                key={q}
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => add.mutate({ id: t.id, name: t.name, value: q })}
              >
                +{num(q)}
                {t.unit ? ` ${t.unit}` : ""}
              </Button>
            ))}
            <Button size="sm" variant={t.quickAdd.length ? "ghost" : "outline"} onClick={() => onLog(t)}>
              {isSkill ? "Rate" : "Log"}
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
}

/** The week as a small line: only logged days are points, joined in order. */
function WeekLine({ week }: { week: T["week"] }) {
  const W = 9 * 7 + 4 * 6;
  const H = 34;
  const vals = week.map((d) => d.value).filter((v): v is number => v !== null);
  if (!vals.length) return <div className="h-[34px]" />;
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const y = (v: number) => (hi === lo ? H / 2 : 4 + (1 - (v - lo) / (hi - lo)) * (H - 8));
  const pts = week
    .map((d, i) => (d.value === null ? null : ([i * 13 + 4.5, y(d.value)] as const)))
    .filter((p): p is readonly [number, number] => p !== null);
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="overflow-visible" aria-hidden="true">
      {pts.length > 1 && (
        <polyline
          points={pts.map((p) => p.join(",")).join(" ")}
          fill="none"
          stroke="var(--c)"
          strokeWidth={1.5}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      )}
      {pts.map(([x, yy]) => (
        <circle key={x} cx={x} cy={yy} r={2.25} fill="var(--c)" />
      ))}
    </svg>
  );
}
