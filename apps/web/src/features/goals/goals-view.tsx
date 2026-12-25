"use client";
import { ArrowRight, ChevronLeft, ChevronRight, Link2, Plus } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { StatusArt } from "@/components/common/status-art";
import { useWorkspace } from "@/components/shell/workspace-context";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { num, shortDate } from "@/lib/format";
import { useShowXp } from "@/lib/preferences";
import { useToday } from "@/lib/use-today";
import { type Goal, useGoals, useUpdateGoal, useUpdateStep } from "./api";
import { GoalDialog } from "./goal-dialog";
import { Bar, GoalTabs, LinkChip, linkSentence, SizeBadge, XpPill } from "./parts";

export function useGoalYear() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const raw = Number(params.get("year"));
  const year = Number.isInteger(raw) && raw >= 2000 && raw <= 2100 ? raw : undefined;
  const setYear = (y: number, current: number) =>
    router.replace(y === current ? pathname : `${pathname}?year=${y}`, { scroll: false });
  return { year, setYear };
}

export function YearSwitch({
  years,
  year,
  onYear,
}: {
  years: number[];
  year: number;
  current: number;
  onYear: (y: number) => void;
}) {
  if (years.length < 2) return null;
  // A stepper, not buttons: the Goals/Timeline switch beside it is the only segmented control here.
  const sorted = [...years].sort((a, b) => a - b);
  const i = sorted.indexOf(year);
  const prev = sorted[i - 1];
  const next = sorted[i + 1];
  return (
    <fieldset className="flex items-center gap-1" aria-label="Year">
      <Button
        variant="ghost"
        size="icon"
        className="size-8"
        aria-label={prev ? `Show ${prev}` : "No earlier year"}
        disabled={prev === undefined}
        onClick={() => prev !== undefined && onYear(prev)}
      >
        <ChevronLeft />
      </Button>
      <span className="min-w-12 text-center font-medium text-sm tabular-nums" aria-live="polite">
        {year}
      </span>
      <Button
        variant="ghost"
        size="icon"
        className="size-8"
        aria-label={next ? `Show ${next}` : "No later year"}
        disabled={next === undefined}
        onClick={() => next !== undefined && onYear(next)}
      >
        <ChevronRight />
      </Button>
    </fieldset>
  );
}

export function GoalsView() {
  const showXp = useShowXp();
  const { workspace } = useWorkspace();
  const today = useToday();
  const { year, setYear } = useGoalYear();
  const ws = workspace?.id;
  const q = useGoals(ws, year);
  const [open, setOpen] = useState(false);
  const router = useRouter();
  if (!ws || !today) return <Skeleton className="mx-auto h-[60svh] w-full max-w-5xl rounded-xl" />;
  const current = Number(today.slice(0, 4));
  const data = q.data;
  const y = data?.year ?? year ?? current;
  const active = data?.goals.filter((g) => g.status === "active") ?? [];
  const done = data?.goals.filter((g) => g.status === "done") ?? [];
  const resting = data?.goals.filter((g) => g.status === "paused" || g.status === "dropped") ?? [];
  const xp = data?.goals.reduce((n, g) => n + g.xpEarned, 0) ?? 0;
  const shared = workspace?.kind !== "personal";
  const canWrite = workspace?.role !== "viewer";

  return (
    <div className="mx-auto grid w-full max-w-5xl grid-cols-[minmax(0,1fr)] gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-semibold text-2xl tracking-tight">{y} goals</h1>
          <p className="text-muted-foreground text-sm">
            {!data
              ? "\u00a0"
              : data.goals.length === 0
                ? "No goals yet"
                : `${done.length} of ${data.goals.length - resting.length} done${showXp ? ` · ${num(xp)} XP from goals` : ""}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <GoalTabs active="list" />
          {data && <YearSwitch years={data.years} year={y} current={current} onYear={(n) => setYear(n, current)} />}
          {canWrite && (
            <Button onClick={() => setOpen(true)}>
              <Plus /> New goal
            </Button>
          )}
        </div>
      </header>

      {!data ? (
        <div className="grid gap-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-40 rounded-xl" />
          ))}
        </div>
      ) : data.goals.length === 0 ? (
        <Card className="grid justify-items-center gap-3 px-6 py-12 text-center">
          <StatusArt kind="empty" className="mb-1 w-24" />
          <p className="font-medium">{y === current ? "Start your year with one goal" : `No goals due in ${y}`}</p>
          <p className="max-w-lg text-muted-foreground text-sm">
            A goal is a checklist of steps you choose, like “Save ₱100,000” or “Run a 5K”.{" "}
            {shared
              ? "Steps can tick themselves from a shared savings goal."
              : "Steps can tick themselves from your trackers."}{" "}
            {showXp && "Each step gives +20 XP."}
          </p>
          {canWrite && (
            <Button onClick={() => setOpen(true)}>
              <Plus /> New goal
            </Button>
          )}
        </Card>
      ) : (
        <>
          {active.length > 0 && (
            <div className="grid gap-3">
              {active.map((g) => (
                <GoalCard key={g.id} ws={ws} goal={g} canWrite={canWrite} />
              ))}
            </div>
          )}
          {done.length > 0 && (
            <section className="grid gap-3">
              <h2 className="text-muted-foreground text-sm">Done · {done.length}</h2>
              {done.map((g) => (
                <GoalCard key={g.id} ws={ws} goal={g} canWrite={canWrite} />
              ))}
            </section>
          )}
          {resting.length > 0 && <Resting ws={ws} goals={resting} canWrite={canWrite} />}
        </>
      )}
      <GoalDialog
        ws={ws}
        today={today}
        open={open}
        onOpenChange={setOpen}
        onCreated={(id) => router.push(`/goals/${id}`)}
      />
    </div>
  );
}

function GoalCard({ ws, goal, canWrite }: { ws: string; goal: Goal; canWrite: boolean }) {
  const showXp = useShowXp();
  const next = goal.steps.find((s) => !s.done);
  const linked = goal.steps.find((s) => s.link);
  const tick = useUpdateStep(ws);
  const isDone = goal.status === "done";
  return (
    <Card className="relative gap-3 p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="grid min-w-0 gap-1">
          <h3 className="font-medium">
            <Link
              href={`/goals/${goal.id}`}
              className="after:absolute after:inset-0 hover:underline focus-visible:underline focus-visible:outline-none"
            >
              {goal.title}
            </Link>
          </h3>
          <div className="flex flex-wrap items-center gap-2 text-muted-foreground text-sm">
            <span>
              {isDone && goal.statusOn ? `Done ${shortDate(goal.statusOn)}` : `Due ${shortDate(goal.dueDate)}`}
            </span>
            {linked && <LinkChip step={linked} />}
          </div>
        </div>
        <SizeBadge goal={goal} />
      </div>
      <Bar value={goal.done} total={goal.total} />
      {showXp && isDone && goal.bonus.dueOn && (
        <p className="text-muted-foreground text-xs">
          Finishing bonus +{goal.bonus.amount} XP arrives {shortDate(goal.bonus.dueOn)}.
        </p>
      )}
      {next && (
        <div className="relative z-10 flex min-w-0 items-center gap-3 rounded-md border px-3 py-2.5">
          {next.link ? (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-muted-foreground text-xs">
              <Link2 className="size-3" /> Auto
            </span>
          ) : (
            <Checkbox
              aria-label={`Tick ${next.title}`}
              checked={false}
              disabled={!canWrite || tick.isPending}
              onCheckedChange={() => tick.mutate({ id: goal.id, stepId: next.id, done: true, title: next.title })}
            />
          )}
          <span className="grid min-w-0 flex-1">
            <span className="truncate text-sm">{next.title}</span>
            <span className="truncate text-muted-foreground text-xs">
              {next.link
                ? linkSentence(next, goal.startDate)
                : `Next step${next.dueDate ? ` · due ${shortDate(next.dueDate)}` : ""}`}
            </span>
          </span>
          <XpPill earned={0} />
        </div>
      )}
    </Card>
  );
}

function Resting({ ws, goals, canWrite }: { ws: string; goals: Goal[]; canWrite: boolean }) {
  const update = useUpdateGoal(ws);
  return (
    <section id="paused" className="grid gap-2">
      <div>
        <h2 className="text-muted-foreground text-sm">Paused and dropped · {goals.length}</h2>
        <p className="text-muted-foreground text-xs">
          Nothing here counts against you. Resume a goal whenever it fits again.
        </p>
      </div>
      <Card className="gap-0 p-0">
        {goals.map((g) => (
          <div key={g.id} className="flex flex-wrap items-center gap-3 border-b px-5 py-3 last:border-b-0">
            <div className="grid min-w-0 flex-1">
              <Link href={`/goals/${g.id}`} className="truncate text-sm hover:underline">
                {g.title}
              </Link>
              <span className="text-muted-foreground text-xs">
                {g.status === "paused" ? "Paused" : "Dropped"}
                {g.statusOn ? ` ${shortDate(g.statusOn)}` : ""} · {g.done} of {g.total} steps done ·{" "}
                {g.size[0]!.toUpperCase() + g.size.slice(1)}
              </span>
            </div>
            <span className="rounded-full border px-2 py-0.5 text-muted-foreground text-xs">
              {g.status === "paused" ? "Paused" : "Dropped"}
            </span>
            {canWrite && (
              <Button
                variant="outline"
                size="sm"
                disabled={update.isPending}
                onClick={() => update.mutate({ id: g.id, status: "active" })}
              >
                <ArrowRight /> Resume
              </Button>
            )}
          </div>
        ))}
      </Card>
    </section>
  );
}
