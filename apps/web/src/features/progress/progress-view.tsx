"use client";
import { Check, Flame, Lock } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ResponsiveDialog } from "@/components/common/responsive-dialog";
import { ProgressSkeleton } from "@/components/common/skeletons";
import { StatusPanel } from "@/components/common/status-art";
import { useWorkspace } from "@/components/shell/workspace-context";
import { Badge as Chip } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useGoals } from "@/features/goals/api";
import { useMe } from "@/lib/api";
import { addDaysLocal, num, shortDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { type Badge, type ProgressPage, useProgressPage } from "./api";
import { BadgeEmblem } from "./badge-emblem";

const WEEKDAY_LABELS = ["Mon", "", "Wed", "", "Fri", "", ""];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const LEVEL_BG = [
  "var(--muted)",
  "color-mix(in srgb, var(--color-habit) 30%, var(--muted))",
  "color-mix(in srgb, var(--color-habit) 55%, var(--muted))",
  "color-mix(in srgb, var(--color-habit) 78%, var(--muted))",
  "var(--color-habit)",
];
const longDay = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

export function ProgressView() {
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const yearParam = Number(params.get("year")) || undefined;
  const q = useProgressPage(yearParam);
  const [xpHelp, setXpHelp] = useState(false);
  const [badge, setBadge] = useState<Badge | null>(null);
  const setYear = (y: number) =>
    router.replace(y === q.data?.years.at(-1) ? path : `${path}?year=${y}`, { scroll: false });
  const prefs = useMe().data?.preferences;

  if (prefs && !prefs.showXp)
    return (
      <StatusPanel
        kind="empty"
        title="XP is off"
        action={
          <Button asChild variant="outline">
            <Link href="/settings/game">Game settings</Link>
          </Button>
        }
      >
        Levels, streaks and badges are hidden. Your progress is still kept, and turning XP back on shows it again.
      </StatusPanel>
    );

  if (q.isError)
    return (
      <StatusPanel
        kind="error"
        title="Couldn't load your progress"
        action={<Button onClick={() => q.refetch()}>Try again</Button>}
      >
        {q.error.message}
      </StatusPanel>
    );
  if (!q.data) return <ProgressSkeleton />;
  const d = q.data;
  const fresh = d.player.totalXp === 0;
  const earned = d.badges.filter((b) => b.earnedOn).length;

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-semibold text-2xl tracking-tight">Progress</h1>
          <p className="mt-1 text-muted-foreground text-sm">
            XP is added for you when you log, finish tasks and meet your own goals.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => setXpHelp(true)}>
          How XP works
        </Button>
      </div>

      {fresh && (
        <Card className="flex flex-row flex-wrap items-center justify-between gap-3 p-4">
          <p className="text-sm">
            <span className="font-medium">Your progress starts with your first log.</span>{" "}
            <span className="text-muted-foreground">Log water, finish a task or write in your diary to earn XP.</span>
          </p>
          <Button size="sm" asChild>
            <Link href="/today">Go to Today</Link>
          </Button>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <LevelCard d={d} />
        <HistoryCard d={d} />
      </div>

      <ActivityCard d={d} onYear={setYear} />

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card className="gap-3 p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-medium text-sm">Badges</h2>
            <span className="text-muted-foreground text-xs">
              {earned} of {d.badges.length} earned
            </span>
          </div>
          <ul className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
            {d.badges.map((b) => (
              <li key={b.key}>
                <BadgeTile b={b} onOpen={() => setBadge(b)} />
              </li>
            ))}
          </ul>
          <p className="text-muted-foreground text-xs">
            Badges are optional. They never expire and are never taken away.
          </p>
        </Card>
        <YearGoals year={d.year} />
      </div>

      <XpHelp open={xpHelp} onOpenChange={setXpHelp} />
      <BadgeDetail b={badge} onOpenChange={(o) => !o && setBadge(null)} />
    </div>
  );
}

function LevelCard({ d }: { d: ProgressPage }) {
  const p = d.player;
  const r = 44;
  const c = 2 * Math.PI * r;
  const frac = p.next ? p.into / p.next : 0;
  return (
    <Card className="gap-4 p-4">
      <div className="flex items-center gap-4">
        <svg
          viewBox="0 0 104 104"
          className="size-[104px] shrink-0"
          role="img"
          aria-label={`Level ${p.level}, ${Math.round(frac * 100)}% to level ${p.level + 1}`}
        >
          <circle cx="52" cy="52" r={r} fill="none" strokeWidth="8" stroke="var(--muted)" />
          <circle
            cx="52"
            cy="52"
            r={r}
            fill="none"
            strokeWidth="8"
            stroke="var(--xp)"
            strokeLinecap="round"
            strokeDasharray={`${c * frac} ${c}`}
            transform="rotate(-90 52 52)"
          />
          <text x="52" y="50" textAnchor="middle" className="fill-muted-foreground text-[11px]">
            Level
          </text>
          <text x="52" y="70" textAnchor="middle" className="fill-foreground font-semibold text-[22px]">
            {p.level}
          </text>
        </svg>
        <div className="min-w-0">
          <p className="font-semibold text-lg tracking-tight">
            {num(p.into)} / {num(p.next)} XP
          </p>
          <p className="text-muted-foreground text-sm">
            {num(p.next - p.into)} XP to level {p.level + 1}
          </p>
          <p className="mt-1 text-muted-foreground text-xs tabular-nums">{num(p.totalXp)} XP in total</p>
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-t pt-3 sm:grid-cols-4">
        <Stat label="Streak">
          <span className="inline-flex items-center gap-1">
            <Flame className="size-4 text-streak" />
            {p.streak} {p.streak === 1 ? "day" : "days"}
          </span>
          <span className="block font-normal text-muted-foreground text-xs">
            {p.restDays > 0
              ? `${p.restDays} rest ${p.restDays === 1 ? "day" : "days"} saved`
              : p.level < 8
                ? "First rest day at level 8"
                : `Next rest day at ${Math.ceil((p.streak + 1) / 14) * 14} days`}
          </span>
          {p.restUsedOn && p.restUsedOn >= addDaysLocal(d.today, -7) && (
            <span className="block font-normal text-muted-foreground text-xs">
              A rest day kept it going on {shortDate(p.restUsedOn)}
            </span>
          )}
        </Stat>
        <Stat label="Longest">
          {p.longestStreak} {p.longestStreak === 1 ? "day" : "days"}
        </Stat>
        <Stat label={`XP in ${d.year}`}>{num(d.stats.yearXp)}</Stat>
        <Stat label="Active days">{d.stats.activeDays}</Stat>
      </dl>
    </Card>
  );
}

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="mt-0.5 font-medium text-sm">{children}</dd>
    </div>
  );
}

function HistoryCard({ d }: { d: ProgressPage }) {
  const max = Math.max(20, ...d.history.map((h) => h.xp));
  const total = d.history.reduce((s, h) => s + h.xp, 0);
  return (
    <Card className="gap-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-medium text-sm">Last 14 days</h2>
        <span className="text-muted-foreground text-xs tabular-nums">{num(total)} XP</span>
      </div>
      <ol className="flex h-32 items-end gap-1.5" aria-label="XP per day, last 14 days">
        {d.history.map((h) => (
          <li
            key={h.date}
            className="flex h-full flex-1 flex-col items-center justify-end gap-1"
            title={`${longDay(h.date)}: ${h.xp} XP`}
          >
            <span className="sr-only">
              {longDay(h.date)}: {h.xp} XP
            </span>
            <span
              aria-hidden
              className={cn("block w-full max-w-6 rounded-[3px]", h.xp ? "bg-xp" : "bg-muted")}
              style={{ height: `${h.xp ? Math.max(6, (h.xp / max) * 100) : 4}%` }}
            />
          </li>
        ))}
      </ol>
      <div className="flex justify-between text-[11px] text-muted-foreground" aria-hidden>
        <span>{shortDate(d.history[0]!.date)}</span>
        <span>Today</span>
      </div>
      {d.stats.bestDay && (
        <p className="text-muted-foreground text-xs">
          Best day in {d.year}: {longDay(d.stats.bestDay.date)}, {num(d.stats.bestDay.xp)} XP
        </p>
      )}
    </Card>
  );
}

function ActivityCard({ d, onYear }: { d: ProgressPage; onYear: (y: number) => void }) {
  const scroller = useRef<HTMLDivElement>(null);
  // The whole year, January to December. Days before you started and days still to come are drawn as faint
  // outlines, so an empty start of the year reads as "not yet", never as missed days.
  const shown = useMemo(() => {
    const byDate = new Map(d.activity.map((a) => [a.date, a]));
    const days: { date: string; xp: number; level: number; out: "before" | "after" | null }[] = [];
    const start = d.player.firstDay ?? d.today;
    for (let t = Date.UTC(d.year, 0, 1); t <= Date.UTC(d.year, 11, 31); t += 86_400_000) {
      const date = new Date(t).toISOString().slice(0, 10);
      const a = byDate.get(date);
      const out = date < start ? "before" : date > d.today ? "after" : null;
      days.push({ date, xp: a?.xp ?? 0, level: a?.level ?? 0, out });
    }
    return days;
  }, [d]);
  // Weeks start on Monday, like the Calendar and Diary. Pad so the first day sits on its weekday.
  const firstDow = (new Date(`${shown[0]!.date}T00:00:00Z`).getUTCDay() + 6) % 7;
  const cells: ((typeof shown)[number] | null)[] = [...Array(firstDow).fill(null), ...shown];
  const weeks = Math.ceil(cells.length / 7);
  const monthCols = MONTHS.flatMap((m, i) => {
    const idx = shown.findIndex((a) => Number(a.date.slice(5, 7)) === i + 1);
    return idx < 0 ? [] : [{ m, col: Math.floor((idx + firstDow) / 7) }];
  });
  useEffect(() => {
    // On narrow screens, show the current weeks first.
    const el = scroller.current;
    if (el && d.year === Number(d.today.slice(0, 4))) {
      const i = shown.findIndex((a) => a.date === d.today);
      // Today's week is in the last column or two.
      if (i >= 0) el.scrollLeft = el.scrollWidth;
    }
  }, [d, shown]);
  const active = d.activity.filter((a) => a.xp > 0).length;
  return (
    <Card className="gap-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-medium text-sm">
          {active} active {active === 1 ? "day" : "days"} in {d.year}
        </h2>
        {d.years.length > 1 && (
          <ToggleGroup
            type="single"
            size="sm"
            variant="outline"
            value={String(d.year)}
            onValueChange={(v) => v && onYear(Number(v))}
            aria-label="Year"
          >
            {d.years.map((y) => (
              <ToggleGroupItem key={y} value={String(y)} className="px-3 text-xs">
                {y}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        )}
      </div>
      {/* Scrolls sideways on phones: focusable so keyboard users can scroll it too. */}
      <section
        ref={scroller}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable region must be reachable by keyboard
        tabIndex={0}
        aria-label={`Activity in ${d.year}`}
        className="overflow-x-auto rounded-sm pb-1 outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        {/* Squares grow to fill the card when there are few weeks to show (up to 22 px), and keep 12 px with
            sideways scrolling when there are many. */}
        <div
          role="img"
          aria-label={`Activity in ${d.year}: ${active} days with XP. Darker squares mean more XP that day.`}
          className="grid gap-[3px] text-[10px] text-muted-foreground"
          style={{
            gridTemplateColumns: `28px repeat(${weeks}, minmax(12px, 1fr))`,
            maxWidth: `${28 + weeks * 25}px`,
            minWidth: `${28 + weeks * 15}px`,
          }}
        >
          {monthCols.map((mc, i) => (
            <span
              key={mc.m}
              aria-hidden
              style={{
                gridRow: 1,
                gridColumn: `${mc.col + 2} / span ${Math.max(1, (monthCols[i + 1]?.col ?? weeks) - mc.col)}`,
              }}
            >
              {mc.m}
            </span>
          ))}
          {WEEKDAY_LABELS.map((l, i) => (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: fixed seven rows
              key={i}
              aria-hidden
              className="self-center leading-none"
              style={{ gridRow: i + 2, gridColumn: 1 }}
            >
              {l}
            </span>
          ))}
          {cells.map((c, i) =>
            c ? (
              <span
                key={c.date}
                title={`${longDay(c.date)}: ${
                  c.out === "after"
                    ? "still to come"
                    : c.out === "before" && !c.xp
                      ? "before you started"
                      : c.xp
                        ? `${num(c.xp)} XP`
                        : "no XP"
                }`}
                className={cn(
                  "aspect-square rounded-[2px]",
                  c.out && !c.xp && "border border-border/70 border-dashed",
                  c.date === d.today && "outline outline-1 outline-foreground outline-offset-1",
                )}
                style={{
                  background: c.out && !c.xp ? "transparent" : LEVEL_BG[c.level],
                  gridRow: (i % 7) + 2,
                  gridColumn: Math.floor(i / 7) + 2,
                }}
              />
            ) : null,
          )}
        </div>
      </section>
      <div className="flex items-center justify-end gap-1.5 text-[11px] text-muted-foreground" aria-hidden>
        Less
        {LEVEL_BG.map((bg) => (
          <span key={bg} className="size-3 rounded-[2px]" style={{ background: bg }} />
        ))}
        More
      </div>
    </Card>
  );
}

function BadgeTile({ b, onOpen }: { b: Badge; onOpen: () => void }) {
  const got = !!b.earnedOn;
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        "flex h-full w-full items-start gap-3 rounded-lg border p-3 text-left hover:bg-accent",
        !got && "border-dashed",
      )}
      aria-label={`${b.name}, ${got ? `earned ${shortDate(b.earnedOn!)}` : `locked, ${b.value} of ${b.target}`}`}
    >
      <BadgeEmblem badge={b.key} earned={got} />
      <span className="grid min-w-0 flex-1 gap-1">
        <span className={cn("truncate font-medium text-sm", !got && "text-muted-foreground")}>{b.name}</span>
        <span className="line-clamp-2 text-muted-foreground text-xs">{b.how}</span>
        {got ? (
          <span className="text-muted-foreground text-xs">Earned {shortDate(b.earnedOn!)}</span>
        ) : (
          <span className="mt-0.5 block h-1 overflow-hidden rounded-full bg-muted" aria-hidden>
            <span className="block h-full bg-foreground/60" style={{ width: `${(b.value / b.target) * 100}%` }} />
          </span>
        )}
      </span>
    </button>
  );
}

function BadgeDetail({ b, onOpenChange }: { b: Badge | null; onOpenChange: (o: boolean) => void }) {
  return (
    <ResponsiveDialog open={!!b} onOpenChange={onOpenChange} title={b?.name ?? "Badge"} description={b?.how}>
      {b && (
        <div className="grid gap-3 pb-4">
          <BadgeEmblem badge={b.key} earned={!!b.earnedOn} className="size-20" />
          {b.earnedOn ? (
            <Chip variant="outline" className="w-fit border-[var(--ok)] text-[var(--ok)]">
              <Check /> Earned {shortDate(b.earnedOn)}
            </Chip>
          ) : (
            <>
              <Chip variant="outline" className="w-fit">
                <Lock /> Locked
              </Chip>
              <div className="grid gap-1.5">
                <span className="flex justify-between text-sm">
                  <span>Progress</span>
                  <span className="tabular-nums">
                    {num(b.value)} / {num(b.target)}
                  </span>
                </span>
                <span className="block h-1.5 overflow-hidden rounded-full bg-muted">
                  <span className="block h-full bg-foreground/60" style={{ width: `${(b.value / b.target) * 100}%` }} />
                </span>
              </div>
            </>
          )}
          <p className="text-muted-foreground text-sm">Badges never expire and are never taken away once earned.</p>
        </div>
      )}
    </ResponsiveDialog>
  );
}

const RULES: [string, string][] = [
  ["Log a tracker", "+5 XP, first 3 logs per tracker a day"],
  ["Log food", "+5 XP, first 5 a day"],
  ["Record an expense or income", "+5 XP, first 5 a day"],
  ["Finish a task", "+10 XP"],
  ["Write in your diary or log a mood today", "+10 XP once a day"],
  ["Meet one of your own daily goals", "+20 XP"],
  ["Tick a year goal step", "+20 XP"],
  ["Finish a year goal", "Small +100, Medium +300, Big +750"],
  ["Every 7 days in a row", "+25 XP"],
];

function XpHelp({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title="How XP works"
      description="XP is a small thank-you for using Gawi. It is added automatically and never bought."
    >
      <div className="grid gap-4 pb-4 text-sm">
        <table className="w-full">
          <tbody>
            {RULES.map(([what, xp]) => (
              <tr key={what} className="border-b last:border-0">
                <td className="py-2 pr-3">{what}</td>
                <td className="py-2 text-right text-muted-foreground text-xs tabular-nums">{xp}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-muted-foreground">
          Levels 1 and 2 take 100 XP each, then each level takes 100 more than the last. Your streak counts the days in
          a row you earned any XP. Undoing something takes its XP back.
        </p>
        <p className="text-muted-foreground">
          Rest days keep your streak when you miss a day. You get one at level 8 and one for every 14 days in a row, and
          can hold up to 3. One is used by itself when a day would break your streak.
        </p>
      </div>
    </ResponsiveDialog>
  );
}

function YearGoals({ year }: { year: number }) {
  const { workspaces } = useWorkspace();
  const personal = workspaces.find((w) => w.kind === "personal");
  const goals = useGoals(personal?.id, year).data?.goals ?? [];
  const done = goals.filter((g) => g.status === "done").length;
  return (
    <Card className="gap-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-medium text-sm">{year} goals</h2>
        <Link href="/goals" className="text-muted-foreground text-xs hover:text-foreground hover:underline">
          All goals
        </Link>
      </div>
      {goals.length === 0 ? (
        <p className="text-muted-foreground text-sm">No goals for {year} yet.</p>
      ) : (
        <>
          <p className="text-muted-foreground text-xs">
            {done} of {goals.length} done
          </p>
          <ul className="grid gap-2.5">
            {goals.slice(0, 6).map((g) => (
              <li key={g.id}>
                <Link href={`/goals/${g.id}`} className="grid gap-1 rounded-md p-1 hover:bg-muted">
                  <span className="flex justify-between gap-2 text-sm">
                    <span className={cn("truncate", g.status === "done" && "text-muted-foreground line-through")}>
                      {g.title}
                    </span>
                    <span className="shrink-0 text-muted-foreground text-xs tabular-nums">
                      {g.done}/{g.total}
                    </span>
                  </span>
                  <span className="block h-1 overflow-hidden rounded-full bg-muted" aria-hidden>
                    <span
                      className="block h-full bg-[var(--ok)]"
                      style={{ width: `${(g.done / Math.max(1, g.total)) * 100}%` }}
                    />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}
