"use client";
import Link from "next/link";
import { TimelineBody, TimelineSkeleton } from "@/components/common/skeletons";
import { useWorkspace } from "@/components/shell/workspace-context";
import { Card } from "@/components/ui/card";
import { shortDate } from "@/lib/format";
import { useToday } from "@/lib/use-today";
import { cn } from "@/lib/utils";
import { type Goal, useGoals } from "./api";
import { useGoalYear, YearSwitch } from "./goals-view";
import { GoalTabs } from "./parts";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Position of a date on the year, 0 to 100, from (date - Jan 1) / days in year. Plain CSS, no chart library. */
function pos(day: string, year: number) {
  const start = Date.UTC(year, 0, 1);
  const len = Date.UTC(year + 1, 0, 1) - start;
  const t = Date.parse(`${day}T00:00:00Z`);
  return Math.min(100, Math.max(0, ((t - start) / len) * 100));
}

export function GoalTimelineView() {
  const { workspace } = useWorkspace();
  const today = useToday();
  const { year, setYear } = useGoalYear();
  const q = useGoals(workspace?.id, year);
  if (!workspace || !today) return <TimelineSkeleton />;
  const current = Number(today.slice(0, 4));
  const data = q.data;
  const y = data?.year ?? year ?? current;
  const goals = data?.goals.filter((g) => g.status === "active" || g.status === "done") ?? [];
  const todayPos = today.startsWith(String(y)) ? pos(today, y) : null;
  return (
    <div className="mx-auto grid w-full max-w-5xl grid-cols-[minmax(0,1fr)] gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-semibold text-2xl tracking-tight">Goals in {y}</h1>
          <p className="text-muted-foreground text-sm">
            {data
              ? `${goals.length} ${goals.length === 1 ? "goal" : "goals"}${todayPos !== null ? ` · today is ${shortDate(today)}` : ""}`
              : "\u00a0"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <GoalTabs active="timeline" />
          {data && <YearSwitch years={data.years} year={y} current={current} onYear={(n) => setYear(n, current)} />}
        </div>
      </header>
      {!data ? (
        <TimelineBody />
      ) : goals.length === 0 ? (
        <Card className="px-6 py-12 text-center text-muted-foreground text-sm">
          No goals due in {y}.{" "}
          <Link className="underline underline-offset-2" href="/goals">
            Add one on Goals
          </Link>
          .
        </Card>
      ) : (
        <Card className="gap-3 p-5">
          <div>
            <h2 className="font-medium">Timeline</h2>
            <p className="text-muted-foreground text-sm">
              Filled dot is a done step, open dot is still to do, the amber line is today
            </p>
          </div>
          <div className="grid">
            <div className="grid grid-cols-1 md:grid-cols-[12rem_minmax(0,1fr)]">
              <span className="hidden md:block" />
              <div className="relative h-6 border-b">
                {MONTHS.map((m, i) => (
                  <span
                    key={m}
                    className="absolute top-0 text-muted-foreground text-xs"
                    style={{ left: `${pos(`${y}-${String(i + 1).padStart(2, "0")}-01`, y)}%` }}
                  >
                    {/* Phones: every third month (Jan, Apr, Jul, Oct) instead of J F M A M J J… */}
                    <span className="md:hidden">{i % 3 === 0 ? m : ""}</span>
                    <span className="hidden md:inline">{m}</span>
                  </span>
                ))}
              </div>
            </div>
            {goals.map((g) => (
              <Row key={g.id} goal={g} year={y} todayPos={todayPos} />
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

function Row({ goal, year, todayPos }: { goal: Goal; year: number; todayPos: number | null }) {
  const start = pos(goal.startDate, year);
  const end = pos(goal.status === "done" && goal.statusOn ? goal.statusOn : goal.dueDate, year);
  const doneDays = goal.steps.filter((s) => s.done && s.doneOn).map((s) => s.doneOn!);
  const reached = doneDays.length ? pos(doneDays.sort().at(-1)!, year) : start;
  const isDone = goal.status === "done";
  return (
    <div className="grid grid-cols-1 items-center gap-1 border-b py-3 last:border-b-0 md:grid-cols-[12rem_minmax(0,1fr)] md:gap-0">
      <div className="min-w-0 pr-3">
        <Link href={`/goals/${goal.id}`} className="text-sm hover:underline">
          {goal.title}
        </Link>
        <p className="text-muted-foreground text-xs">
          {isDone && goal.statusOn
            ? `Done ${shortDate(goal.statusOn)}`
            : `${goal.done} of ${goal.total} steps · due ${shortDate(goal.dueDate)}`}
        </p>
      </div>
      <div className="relative h-5" role="img" aria-label={`${goal.title}: ${goal.done} of ${goal.total} steps done`}>
        <div
          className="absolute top-1/2 h-0.5 -translate-y-1/2 bg-muted"
          style={{ left: `${start}%`, width: `${Math.max(0, end - start)}%` }}
        />
        <div
          className="absolute top-1/2 h-1 -translate-y-1/2 rounded-full bg-foreground"
          style={{ left: `${start}%`, width: `${Math.max(0, (isDone ? end : reached) - start)}%` }}
        />
        {goal.steps.map((s) => {
          const at = s.done && s.doneOn ? s.doneOn : (s.dueDate ?? goal.dueDate);
          return (
            <span
              key={s.id}
              title={`${s.title}${s.done && s.doneOn ? `, done ${shortDate(s.doneOn)}` : `, due ${shortDate(at)}`}`}
              className={cn(
                "-translate-x-1/2 -translate-y-1/2 absolute top-1/2 size-2.5 rounded-full border-2 border-foreground",
                s.done ? "bg-foreground" : "bg-background",
              )}
              style={{ left: `${pos(at, year)}%` }}
            />
          );
        })}
        {todayPos !== null && (
          <span
            className="-translate-x-1/2 absolute inset-y-0 w-0.5 rounded-full bg-[var(--xp)]"
            style={{ left: `${todayPos}%` }}
          />
        )}
      </div>
    </div>
  );
}
