"use client";
import { Check, Flame, Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { StatusPanel } from "@/components/common/status-art";
import { openQuickLog } from "@/components/shell/quick-log";
import { useWorkspace } from "@/components/shell/workspace-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useSaveDay } from "@/features/diary/api";
import { MOODS } from "@/features/diary/display";
import { AddFoodDialog } from "@/features/food/add-food-dialog";
import { pesos } from "@/features/money/display";
import { useUpdateTask } from "@/features/tasks/api";
import { dueLabel, time12 } from "@/features/tasks/dates";
import { type TodayCard, type TodayData, useTodayScreen } from "@/features/today/api";
import { useAddEntry, useDeleteEntry } from "@/features/trackers/api";
import { colorOf, fmt, formatValue, goalText } from "@/features/trackers/display";
import { LogDialog } from "@/features/trackers/log-dialog";
import { useMe } from "@/lib/api";
import { celebrate } from "@/lib/celebrate";
import { num } from "@/lib/format";
import { useShowXp } from "@/lib/preferences";
import { cn } from "@/lib/utils";

function greeting(hour: number) {
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

/** A daily goal met pays +20 XP on top of the log, so a bigger award means the goal just completed. */
const metGoal = (r: { xp: number }) => r.xp >= 20 && celebrate();

export function TodayView() {
  const showXp = useShowXp();
  const me = useMe();
  const { workspace } = useWorkspace();
  const ws = workspace?.id;
  const q = useTodayScreen(ws);
  const [logging, setLogging] = useState<TodayCard | null>(null);
  const [addingFood, setAddingFood] = useState(false);
  if (!me.data || !workspace || !ws || !q.data)
    return (
      <div className="mx-auto grid w-full max-w-5xl gap-6">
        <Skeleton className="h-14 w-72" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-36" />
          ))}
        </div>
        <Skeleton className="h-64 w-full" />
      </div>
    );
  const d = q.data;
  const tz = me.data.user.timezone ?? "Asia/Manila";
  const now = new Date();
  const hour = Number(
    new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone: tz }).format(now),
  );
  const date = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: tz,
  }).format(now);
  const first = me.data.user.name.split(" ")[0] ?? "";
  const canWrite = workspace.role !== "viewer";
  const empty =
    d.personal &&
    !d.cards.length &&
    !d.habits.length &&
    !d.tasks.length &&
    !d.goals.length &&
    !d.food &&
    !d.bills.length;

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-semibold text-2xl tracking-tight">
            {greeting(hour)}, {first}
          </h1>
          <p className="mt-1 text-muted-foreground text-sm">
            {date}
            {/* Desktop shows the workspace in the breadcrumb and the streak in the header. */}
            <span className="md:hidden"> · {workspace.name}</span>
          </p>
        </div>
        {showXp && (
          <div className="md:hidden">
            <Player p={d.player} />
          </div>
        )}
      </div>

      {empty ? (
        <StatusPanel
          kind="empty"
          title="Your day starts here"
          action={
            <>
              <Button asChild>
                <Link href="/trackers">Add a tracker</Link>
              </Button>
              <Button variant="outline" asChild>
                <Link href="/goals">Set a year goal</Link>
              </Button>
              <Button variant="outline" onClick={openQuickLog}>
                Quick log
              </Button>
            </>
          }
        >
          Track water, sleep or a habit, add tasks with due dates, or set a goal for the year. Today fills up with
          whatever you choose.
        </StatusPanel>
      ) : (
        <>
          {d.personal && (d.cards.length > 0 || d.food) && (
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {d.cards.map((c) => (
                <NumberCard key={c.id} ws={ws} c={c} canWrite={canWrite} onLog={() => setLogging(c)} />
              ))}
              {d.food && <FoodCard f={d.food} onAdd={() => setAddingFood(true)} canWrite={canWrite} />}
            </div>
          )}
          {!d.personal && (
            <p className="text-muted-foreground text-sm">
              In {workspace.name}, Today shows shared tasks, bills and goals. Health, food and your diary stay in your
              Personal workspace.
            </p>
          )}
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <div className="grid gap-4">
              <GoalsCard d={d} />
              <TasksCard ws={ws} d={d} canWrite={canWrite} />
              {d.personal && d.habits.length > 0 && <HabitsCard ws={ws} d={d} />}
            </div>
            <div className="grid gap-4">
              {d.personal && <MoodCard ws={ws} date={d.date} mood={d.mood} />}
              <BillsCard d={d} />
            </div>
          </div>
        </>
      )}

      <LogDialog
        ws={ws}
        tracker={logging}
        last={logging?.last}
        open={!!logging}
        onOpenChange={(o) => !o && setLogging(null)}
      />
      {d.personal && <AddFoodDialog ws={ws} date={d.date} meal={null} open={addingFood} onOpenChange={setAddingFood} />}
    </div>
  );
}

function Player({ p }: { p: TodayData["player"] }) {
  const pct = Math.round((p.into / p.next) * 100);
  return (
    <Link
      href="/progress"
      className="flex items-center gap-3 rounded-lg border px-3 py-2 text-sm hover:bg-accent"
      aria-label={`${p.streak}-day streak, level ${p.level}, ${p.into} of ${p.next} XP to the next level, ${p.todayXp} XP today`}
    >
      <span className="flex items-center gap-1">
        <Flame className="size-4 text-streak" />
        <span className="tabular-nums">{p.streak}</span>
      </span>
      <span className="h-4 w-px bg-border" />
      <span className="font-medium">Level {p.level}</span>
      <span className="h-1.5 w-20 overflow-hidden rounded-full bg-muted">
        <span className="block h-full bg-xp" style={{ width: `${pct}%` }} />
      </span>
      {p.todayXp > 0 && <span className="text-muted-foreground text-xs tabular-nums">+{p.todayXp} today</span>}
    </Link>
  );
}

/** "+250 ml vs yesterday", "Same as yesterday", or nothing when yesterday had no entry. */
function versusYesterday(c: { type: string; unit: string }, today: number | null, yesterday: number | null) {
  if (yesterday === null) return "Nothing logged yesterday";
  const diff = (today ?? 0) - yesterday;
  if (Math.abs(diff) < 1e-9) return "Same as yesterday";
  const t = fmt(c, Math.abs(diff));
  return `${diff > 0 ? "+" : "−"}${t} vs yesterday`;
}

function Bar({ value, color }: { value: number; color: string }) {
  return (
    <span className="block h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
      <span className="block h-full rounded-full" style={{ width: `${Math.min(100, value)}%`, background: color }} />
    </span>
  );
}

function NumberCard({ ws, c, canWrite, onLog }: { ws: string; c: TodayCard; canWrite: boolean; onLog: () => void }) {
  const add = useAddEntry(ws);
  const color = colorOf(c.color);
  const shown = c.aggregation === "latest" ? (c.value ?? c.last) : c.value;
  const v = formatValue(c, shown);
  const p = c.goalValue && c.direction !== "decrease" ? Math.round(((c.value ?? 0) / c.goalValue) * 100) : null;
  const quick = c.aggregation === "sum" && c.type === "number" ? c.quickAdd[0] : undefined;
  return (
    <Card className="flex min-w-0 flex-col gap-2 p-3 sm:p-4">
      <div className="flex items-center justify-between gap-2">
        <Link
          href={`/trackers/${c.id}`}
          className="inline-flex min-w-0 items-center gap-2 font-medium text-sm hover:underline"
        >
          <span className="size-2 shrink-0 rounded-full" style={{ background: color }} />
          <span className="truncate">{c.name}</span>
        </Link>
        {c.met && (
          <>
            <Badge variant="outline" className="hidden border-[var(--ok)] text-[var(--ok)] sm:inline-flex">
              Goal met
            </Badge>
            <Check className="size-4 shrink-0 text-[var(--ok)] sm:hidden" aria-label="Goal met" />
          </>
        )}
      </div>
      <div className="whitespace-nowrap font-semibold text-2xl tracking-tight">
        {v.main}
        {v.unit && <small className="ml-1 font-normal text-muted-foreground text-sm tracking-normal">{v.unit}</small>}
      </div>
      {/* Phones get two cards a row: the short form here, the full sentence from sm up. */}
      <p className="text-muted-foreground text-xs">
        <span className={cn(p !== null && "hidden sm:inline")}>{goalText({ ...c, dailyGoal: true })}</span>
        {p !== null && (
          <>
            <span className="sm:hidden">{Math.min(p, 999)}% of goal</span>
            <span className="hidden sm:inline"> · {Math.min(p, 999)}%</span>
          </>
        )}
      </p>
      {p !== null && <Bar value={p} color={color} />}
      <p className="hidden text-muted-foreground text-xs sm:block">{versusYesterday(c, c.value, c.yesterday)}</p>
      {canWrite && (
        <div className="mt-auto flex flex-wrap gap-2 pt-1">
          {quick !== undefined && (
            <Button
              size="sm"
              variant="outline"
              disabled={add.isPending}
              onClick={() => add.mutate({ id: c.id, name: c.name, value: quick }, { onSuccess: metGoal })}
            >
              <Plus /> {fmt(c, quick)}
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={onLog}>
            Log
          </Button>
        </div>
      )}
    </Card>
  );
}

function FoodCard({ f, onAdd, canWrite }: { f: NonNullable<TodayData["food"]>; onAdd: () => void; canWrite: boolean }) {
  const color = "var(--color-food)";
  const p = f.goal ? Math.round((f.kcal / f.goal) * 100) : null;
  const diff = Math.round(f.kcal - f.yesterday);
  return (
    <Card className="flex min-w-0 flex-col gap-2 p-3 sm:p-4">
      <Link href="/food" className="inline-flex items-center gap-2 font-medium text-sm hover:underline">
        <span className="size-2 rounded-full" style={{ background: color }} />
        Calories
      </Link>
      <div className="whitespace-nowrap font-semibold text-2xl tracking-tight">
        {num(Math.round(f.kcal))}
        <small className="ml-1 font-normal text-muted-foreground text-sm tracking-normal">kcal</small>
      </div>
      <p className="text-muted-foreground text-xs">
        {f.goal ? `Goal ${num(f.goal)} kcal · ${p}%` : "No calorie goal set"}
      </p>
      {p !== null && <Bar value={p} color={p > 100 ? "var(--warn)" : color} />}
      <p className="hidden text-muted-foreground text-xs sm:block">
        {f.yesterday === 0
          ? "Nothing logged yesterday"
          : diff === 0
            ? "Same as yesterday"
            : `${diff > 0 ? "+" : "−"}${num(Math.abs(diff))} kcal vs yesterday`}
      </p>
      {canWrite && (
        <div className="mt-auto pt-1">
          <Button size="sm" variant="outline" onClick={onAdd}>
            <Plus /> Add food
          </Button>
        </div>
      )}
    </Card>
  );
}

function Section({
  title,
  href,
  linkText,
  children,
}: {
  title: string;
  href?: string;
  linkText?: string;
  children: React.ReactNode;
}) {
  return (
    <Card className="gap-2 p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-medium text-sm">{title}</h2>
        {href && (
          <Link
            href={href}
            className="-my-1 inline-flex min-h-6 items-center px-1 text-muted-foreground text-xs hover:text-foreground hover:underline"
          >
            {linkText}
          </Link>
        )}
      </div>
      {children}
    </Card>
  );
}

function GoalsCard({ d }: { d: TodayData }) {
  return (
    <Section title={`${d.year} goals`} href="/goals" linkText="All goals">
      {d.goals.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          No active goals.{" "}
          <Link href="/goals" className="underline underline-offset-4">
            Set one for the year
          </Link>
          .
        </p>
      ) : (
        <ul className="grid gap-3">
          {d.goals.map((g) => (
            <li key={g.id}>
              <Link href={`/goals/${g.id}`} className="grid gap-1.5 rounded-md p-1 hover:bg-muted">
                <span className="flex items-center justify-between gap-2 text-sm">
                  <span className="truncate font-medium">{g.title}</span>
                  <span className="shrink-0 text-muted-foreground text-xs tabular-nums">
                    {g.done}/{g.total}
                  </span>
                </span>
                <Bar value={(g.done / Math.max(1, g.total)) * 100} color="var(--ok)" />
                {g.next && <span className="truncate text-muted-foreground text-xs">Next: {g.next}</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function TasksCard({ ws, d, canWrite }: { ws: string; d: TodayData; canWrite: boolean }) {
  const update = useUpdateTask(ws);
  return (
    <Section title={d.tasksOpen ? `Tasks due · ${d.tasksOpen}` : "Tasks due"} href="/tasks" linkText="All tasks">
      {d.tasks.length === 0 ? (
        <p className="text-muted-foreground text-sm">Nothing due today.</p>
      ) : (
        <ul className="grid">
          {d.tasks.map((t) => {
            const due = dueLabel(t.dueDate, d.date);
            return (
              <li key={t.id} className="flex min-h-11 items-center gap-3 rounded-md px-1 md:min-h-0 md:py-1.5">
                <Checkbox
                  className="rounded-full"
                  checked={t.done}
                  disabled={!canWrite || update.isPending}
                  onCheckedChange={(v) => update.mutate({ id: t.id, status: v === true ? "done" : "todo" })}
                  aria-label={`${t.done ? "Mark not done" : "Mark done"}: ${t.title}`}
                />
                <span className={cn("min-w-0 flex-1 truncate text-sm", t.done && "text-muted-foreground line-through")}>
                  {t.title}
                </span>
                {t.dueTime && <span className="shrink-0 text-muted-foreground text-xs">{time12(t.dueTime)}</span>}
                {t.overdue && due && <span className="shrink-0 text-[var(--warn)] text-xs">Overdue · {due.text}</span>}
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}

function HabitsCard({ ws, d }: { ws: string; d: TodayData }) {
  const add = useAddEntry(ws);
  const del = useDeleteEntry(ws);
  const busy = add.isPending || del.isPending;
  return (
    <Section
      title={`Habits · ${d.habits.filter((h) => h.done).length} of ${d.habits.length}`}
      href="/trackers"
      linkText="Trackers"
    >
      <ul className="grid">
        {d.habits.map((h) => (
          <li key={h.id} className="flex min-h-11 items-center gap-3 rounded-md px-1 md:min-h-0 md:py-1.5">
            <Checkbox
              checked={h.done}
              disabled={busy}
              onCheckedChange={(v) => {
                if (v === true) add.mutate({ id: h.id, name: h.name, value: 1 }, { onSuccess: metGoal });
                else for (const id of h.entryIds) del.mutate(id);
              }}
              aria-label={`${h.name}${h.done ? ", done today" : ""}`}
            />
            <span className={cn("flex-1 text-sm", h.done && "text-muted-foreground")}>{h.name}</span>
            {h.streak > 0 && (
              <span className="flex items-center gap-1 text-muted-foreground text-xs" title={`${h.streak}-day streak`}>
                <Flame className="size-3.5 text-streak" />
                <span className="tabular-nums">{h.streak}</span>
              </span>
            )}
          </li>
        ))}
      </ul>
    </Section>
  );
}

function MoodCard({ ws, date, mood }: { ws: string; date: string; mood: number | null }) {
  const showXp = useShowXp();
  const save = useSaveDay(ws, date);
  return (
    <Section title="How's today?" href="/diary" linkText="Diary">
      <ToggleGroup
        type="single"
        variant="outline"
        size="sm"
        className="w-full"
        value={mood ? String(mood) : ""}
        onValueChange={(v) => save.mutate({ mood: v ? Number(v) : null })}
        aria-label="Mood"
        disabled={save.isPending}
      >
        {MOODS.map((m, i) => (
          <ToggleGroupItem
            key={m}
            value={String(i + 1)}
            className="flex-1 px-1 text-xs data-[state=on]:border-foreground data-[state=on]:bg-foreground data-[state=on]:text-background"
          >
            {m}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <p className="text-muted-foreground text-xs">
        {mood ? "Saved to today's diary." : `One tap saves it to today's diary${showXp ? " (+10 XP once a day)" : ""}.`}
      </p>
    </Section>
  );
}

function BillsCard({ d }: { d: TodayData }) {
  return (
    <Section title="Bills this week" href="/money/bills" linkText="Bills">
      {d.bills.length === 0 ? (
        <p className="text-muted-foreground text-sm">Nothing due in the next 7 days.</p>
      ) : (
        <ul className="grid gap-1">
          {d.bills.map((b) => {
            const due = dueLabel(b.due, d.date);
            return (
              <li key={`${b.kind}-${b.id}`} className="flex items-center gap-3 py-1 text-sm">
                <span className="min-w-0 flex-1 truncate">{b.name}</span>
                <span
                  className={cn("shrink-0 text-xs", b.due < d.date ? "text-[var(--warn)]" : "text-muted-foreground")}
                >
                  {b.due < d.date ? "Overdue" : due?.text}
                </span>
                <span className="shrink-0 text-xs tabular-nums">{pesos(b.amount)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}
