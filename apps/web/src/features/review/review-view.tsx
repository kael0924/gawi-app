"use client";
import { ChevronLeft, ChevronRight, Share2 } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { ReviewBody } from "@/components/common/skeletons";
import { StatusPanel } from "@/components/common/status-art";
import { openQuickLog } from "@/components/shell/quick-log";
import { useWorkspace } from "@/components/shell/workspace-context";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { MOOD_COLOR, MOODS } from "@/features/diary/display";
import { pesos } from "@/features/money/display";
import { colorOf } from "@/features/trackers/display";
import { num, shortDate } from "@/lib/format";
import { useShowXp } from "@/lib/preferences";
import { useToday } from "@/lib/use-today";
import { cn } from "@/lib/utils";
import { type ReadyReview, useReview } from "./api";
import { fmtChange, fmtMetric, type Kind, monthEnd, monthLabel, rangeText } from "./format";
import { HBar, VerdictChip } from "./parts";
import { ShareReviewDialog } from "./share-dialog";

const prevMonth = (ym: string) => {
  const [y, m] = ym.split("-").map(Number) as [number, number];
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
};
const nextMonth = (ym: string) => {
  const [y, m] = ym.split("-").map(Number) as [number, number];
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
};

export function ReviewView() {
  const showXp = useShowXp();
  const today = useToday();
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const { workspace } = useWorkspace();
  const thisYear = today ? Number(today.slice(0, 4)) : 0;
  const month = params.get("month");
  const isMonth = !!month && /^\d{4}-\d{2}$/.test(month);
  const year = Number(params.get("year")) || thisYear;
  const from = isMonth ? `${month}-01` : `${year}-01-01`;
  const to = isMonth ? monthEnd(month!) : `${year}-12-31`;
  // Wait for the user's own today before picking the default year.
  const q = useReview(today ? workspace?.id : undefined, from, to);
  const go = (qs: string) => router.replace(qs ? `${path}?${qs}` : path, { scroll: false });
  const curMonth = (today ?? "").slice(0, 7);
  const [sharing, setSharing] = useState(false);
  const title = isMonth ? `${monthLabel(month!, false)} ${month!.slice(0, 4)}` : `${year} in Gawi`;

  const header = (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="font-semibold text-2xl tracking-tight">
          {isMonth
            ? `${monthLabel(month!, false)} ${month!.slice(0, 4)}`
            : q.data?.ready && q.data.finished
              ? `Your ${year} in Gawi`
              : `Year in review ${year || ""}`}
        </h1>
        <p className="mt-1 text-muted-foreground text-sm">A calm look back at what changed.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <ToggleGroup
          type="single"
          size="sm"
          variant="outline"
          value={isMonth ? "month" : "year"}
          onValueChange={(v) => v && go(v === "month" ? `month=${curMonth}` : "")}
          aria-label="Period"
        >
          <ToggleGroupItem value="year" className="px-3">
            Year
          </ToggleGroupItem>
          <ToggleGroupItem value="month" className="px-3">
            Month
          </ToggleGroupItem>
        </ToggleGroup>
        <div className="flex items-center">
          <Button
            variant="ghost"
            size="icon"
            aria-label={isMonth ? "Previous month" : "Previous year"}
            onClick={() => go(isMonth ? `month=${prevMonth(month!)}` : `year=${year - 1}`)}
          >
            <ChevronLeft />
          </Button>
          <span className="min-w-20 text-center font-medium text-sm">{isMonth ? monthLabel(month!) : year || ""}</span>
          <Button
            variant="ghost"
            size="icon"
            aria-label={isMonth ? "Next month" : "Next year"}
            disabled={isMonth ? month! >= curMonth : year >= thisYear}
            onClick={() => go(isMonth ? `month=${nextMonth(month!)}` : year + 1 === thisYear ? "" : `year=${year + 1}`)}
          >
            <ChevronRight />
          </Button>
        </div>
        <Button variant="outline" size="sm" asChild>
          <Link href="/review/compare">Compare periods</Link>
        </Button>
        {q.data?.ready && workspace && (
          <Button variant="outline" size="sm" onClick={() => setSharing(true)}>
            <Share2 /> Share
          </Button>
        )}
      </div>
      {workspace && (
        <ShareReviewDialog
          open={sharing}
          onOpenChange={setSharing}
          ws={workspace.id}
          from={from}
          to={to}
          name={title}
        />
      )}
    </div>
  );

  if (q.isError) {
    const early = /hasn't started/.test(q.error.message);
    return (
      <div className="mx-auto grid w-full max-w-5xl gap-5">
        {header}
        <StatusPanel
          kind={early ? "empty" : "error"}
          title={early ? "This period hasn't started yet" : "Couldn't load the review"}
        >
          {early ? "Pick a period up to today." : q.error.message}
        </StatusPanel>
      </div>
    );
  }
  if (!q.data)
    return (
      <div className="mx-auto grid w-full max-w-5xl gap-5">
        {header}
        <ReviewBody />
      </div>
    );
  const d = q.data;
  if (!d.ready)
    return (
      <div className="mx-auto grid w-full max-w-5xl gap-5">
        {header}
        <ReviewWaiting logged={d.daysLogged} needed={d.needed} />
      </div>
    );

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-5">
      {header}
      <div
        className={cn("grid gap-5 transition-opacity", q.isPlaceholderData && "opacity-50")}
        aria-busy={q.isPlaceholderData}
      >
        <p className="text-muted-foreground text-sm">
          {d.finished
            ? `${isMonth ? "This month" : "This year"} is finished.`
            : isMonth
              ? `Monthly review. Everything compares with where you were on ${shortDate(addDay(d.from, -1))}. It updates daily until ${shortDate(d.to)}.`
              : `Your year is not over yet. This updates every day until ${shortDate(d.to)}.`}{" "}
          <span className="whitespace-nowrap">{rangeText(d.from, d.end)}.</span>
        </p>

        {d.headlines.length > 0 && (
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Biggest changes">
            {d.headlines.map((h) => (
              <li key={h.key}>
                <Card className="h-full gap-2 p-4">
                  <span className="truncate text-muted-foreground text-xs">{h.label}</span>
                  <span className="font-semibold text-xl tracking-tight">
                    {h.start !== null && (
                      <>
                        <span className="font-normal text-muted-foreground">
                          {fmtMetric(h.kind as Kind, h.unit, h.start)}
                        </span>
                        <span className="mx-1.5 font-normal text-muted-foreground" aria-hidden>
                          →
                        </span>
                        <span className="sr-only"> to </span>
                      </>
                    )}
                    {fmtMetric(h.kind as Kind, h.unit, h.end)}
                  </span>
                  <span className="mt-auto">
                    {h.best ? (
                      <span className="text-muted-foreground text-xs">Best of the {isMonth ? "month" : "year"}</span>
                    ) : (
                      <VerdictChip v={h.verdict} change={h.start !== null ? h.end - h.start : null} />
                    )}
                  </span>
                </Card>
              </li>
            ))}
          </ul>
        )}

        <div className="grid items-start gap-4 lg:grid-cols-2">
          {d.trackers.length > 0 && <TrackersBlock d={d} />}
          {/* Skills and habits share the column beside the (taller) trackers, so neither leaves a hole. */}
          {(d.skills.length > 0 || d.habits.length > 0) && (
            <div className="grid content-start gap-4">
              {d.skills.length > 0 && <SkillsBlock d={d} />}
              {d.habits.length > 0 && <HabitsBlock d={d} />}
            </div>
          )}
          <MoneyBlock d={d} />
          <TasksBlock d={d} />
          {d.mood && d.mood.entries > 0 && <MoodBlock d={d} />}
          {showXp && <GameBlock d={d} isMonth={isMonth} />}
          {d.goals.length > 0 && <GoalsBlock d={d} />}
        </div>
        {!d.personal && (
          <p className="text-muted-foreground text-xs">
            Trackers, skills, habits and diary moods are in your Personal workspace review.
          </p>
        )}
      </div>
    </div>
  );
}

const addDay = (d: string, n: number) => {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};

function Block({
  title,
  sub,
  wide,
  children,
}: {
  title: string;
  sub?: string;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Card className={cn("gap-3 p-4", wide && "lg:col-span-2")}>
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-medium text-sm">{title}</h2>
        {sub && <span className="text-muted-foreground text-xs">{sub}</span>}
      </div>
      {children}
    </Card>
  );
}

function TrackersBlock({ d }: { d: ReadyReview }) {
  return (
    <Block title="Trackers" sub="Start to now">
      <ul className="grid gap-3">
        {d.trackers.map((t) => (
          <li key={t.id} className="grid gap-1">
            <span className="flex items-center justify-between gap-2 text-sm">
              <span className="inline-flex min-w-0 items-center gap-2 font-medium">
                <span className="size-2 shrink-0 rounded-full" style={{ background: colorOf(t.color) }} />
                <span className="truncate">{t.name}</span>
              </span>
              <VerdictChip v={t.verdict === "nodata" ? null : t.verdict} change={t.change} />
            </span>
            <span className="text-sm">
              {t.start !== null && t.end !== null ? (
                <>
                  {fmtMetric(t.kind as Kind, t.unit, t.start)} → {fmtMetric(t.kind as Kind, t.unit, t.end)}
                  {t.change !== null && (
                    <span className="ml-2 text-muted-foreground text-xs">
                      {fmtChange(t.kind as Kind, t.unit, t.change)}
                    </span>
                  )}
                </>
              ) : (
                <span className="text-muted-foreground">
                  Average {fmtMetric(t.kind as Kind, t.unit, t.average)} a logged day
                </span>
              )}
            </span>
            <span className="text-muted-foreground text-xs">
              {t.method === "week-average" ? "First 7 logged days against the last 7" : "Latest entry"}
              {t.bestMonth &&
                ` · Best month: ${monthLabel(t.bestMonth.month, false)} (${fmtMetric(t.kind as Kind, t.unit, t.bestMonth.value)})`}
            </span>
          </li>
        ))}
      </ul>
    </Block>
  );
}

function SkillsBlock({ d }: { d: ReadyReview }) {
  return (
    <Block title="Skills" sub="Rating, start to now">
      <ul className="grid gap-3">
        {d.skills.map((s) => (
          <li key={s.id} className="grid gap-1.5">
            <span className="flex justify-between gap-2 text-sm">
              <span className="truncate font-medium">{s.name}</span>
              <span className="shrink-0 text-xs tabular-nums">
                {s.start} → {s.end} of 10
              </span>
            </span>
            <span className="relative block h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
              <span
                className="absolute inset-y-0 left-0 rounded-full bg-foreground/25"
                style={{ width: `${s.end * 10}%` }}
              />
              <span
                className="absolute inset-y-0 left-0 rounded-full bg-foreground"
                style={{ width: `${Math.min(s.start, s.end) * 10}%` }}
              />
            </span>
            <span className="text-muted-foreground text-xs">
              {s.change ? fmtChange("rating", "", s.change) : "No change"}
              {s.goal ? ` · target ${s.goal}` : ""}
            </span>
          </li>
        ))}
      </ul>
    </Block>
  );
}

function HabitsBlock({ d }: { d: ReadyReview }) {
  return (
    <Block title="Habits" sub="Kept · longest streak">
      <ul className="grid gap-3">
        {d.habits.map((h) => (
          <li key={h.id} className="grid gap-1.5">
            <span className="flex justify-between gap-2 text-sm">
              <span className="truncate font-medium">{h.name}</span>
              <span className="shrink-0 text-xs tabular-nums">{h.pct ?? 0}%</span>
            </span>
            <HBar pct={h.pct ?? 0} color="var(--color-habit)" />
            <span className="text-muted-foreground text-xs">
              {h.kept} of {h.scheduled} {h.unit}s kept · longest {h.longest} {h.longest === 1 ? h.unit : `${h.unit}s`}{" "}
              in a row
            </span>
          </li>
        ))}
      </ul>
    </Block>
  );
}

function MoneyBlock({ d }: { d: ReadyReview }) {
  const m = d.money;
  const top = m.categories[0]?.spent ?? 1;
  return (
    <Block title="Money" sub={m.rate !== null ? `${num(m.rate)}% of income saved` : undefined} wide>
      {m.income === 0 && m.spent === 0 ? (
        <p className="text-muted-foreground text-sm">No income or spending recorded in this period.</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid content-start gap-3">
            <dl className="grid grid-cols-3 gap-3">
              <div>
                <dt className="text-muted-foreground text-xs">Income</dt>
                <dd className="text-sm tabular-nums">{pesos(m.income)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground text-xs">Spending</dt>
                <dd className="text-sm tabular-nums">{pesos(m.spent)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground text-xs">Saved</dt>
                <dd className="text-sm tabular-nums">{pesos(m.saved)}</dd>
              </div>
            </dl>
            {m.rateChange && (
              <p className="flex flex-wrap items-center gap-2 text-sm">
                Savings rate {num(m.rateChange.start)}% → {num(m.rateChange.end)}%
                <span className="text-muted-foreground text-xs">full months</span>
                <VerdictChip v={m.rateChange.verdict} change={m.rateChange.change} />
              </p>
            )}
          </div>
          {m.categories.length > 0 && (
            <div className="grid gap-2">
              <span className="text-muted-foreground text-xs">Top categories</span>
              {m.categories.map((c) => (
                <div key={c.name} className="grid gap-1">
                  <span className="flex justify-between gap-2 text-sm">
                    <span className="truncate">{c.name}</span>
                    <span className="shrink-0 text-xs tabular-nums">{pesos(c.spent)}</span>
                  </span>
                  <HBar pct={(c.spent / top) * 100} color="var(--color-money)" />
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </Block>
  );
}

function TasksBlock({ d }: { d: ReadyReview }) {
  const t = d.tasks;
  const max = Math.max(1, ...t.bars.map((b) => b.n));
  const label = (k: string) => (t.by === "month" ? monthLabel(k, false).slice(0, 3) : shortDate(k));
  return (
    <Block title="Tasks" sub={`${num(t.completed)} completed`}>
      {t.completed === 0 ? (
        <p className="text-muted-foreground text-sm">No tasks completed in this period.</p>
      ) : t.bars.length < 2 ? (
        // One bar is not a chart: say it.
        <p className="text-sm">
          <span className="font-semibold text-2xl tabular-nums">{num(t.completed)}</span>{" "}
          <span className="text-muted-foreground">
            completed
            {t.busiest &&
              `, all in ${t.by === "month" ? monthLabel(t.busiest.key, false) : `the week of ${shortDate(t.busiest.key)}`}`}
          </span>
        </p>
      ) : (
        <>
          <ol className="flex h-24 items-end gap-1.5" aria-label={`Tasks completed by ${t.by}`}>
            {t.bars.map((b) => (
              <li
                key={b.key}
                className="flex h-full flex-1 flex-col items-center justify-end gap-1"
                title={`${label(b.key)}: ${b.n}`}
              >
                <span className="sr-only">
                  {label(b.key)}: {b.n}
                </span>
                <span
                  aria-hidden
                  className="block w-full max-w-6 rounded-[3px] bg-[var(--color-task)]"
                  style={{ height: `${Math.max(6, (b.n / max) * 100)}%` }}
                />
                <span aria-hidden className="text-[10px] text-muted-foreground">
                  {label(b.key)}
                </span>
              </li>
            ))}
          </ol>
          {t.busiest && (
            <p className="text-muted-foreground text-xs">
              Busiest {t.by}:{" "}
              {t.by === "month" ? monthLabel(t.busiest.key, false) : `week of ${shortDate(t.busiest.key)}`} (
              {t.busiest.n})
            </p>
          )}
        </>
      )}
    </Block>
  );
}

function MoodBlock({ d }: { d: ReadyReview }) {
  const m = d.mood!;
  const total = m.counts.reduce((s, n) => s + n, 0);
  const most = total ? m.counts.indexOf(Math.max(...m.counts)) : -1;
  return (
    <Block title="Diary mood" sub={`${m.entries} ${m.entries === 1 ? "entry" : "entries"}`}>
      <ul className="grid gap-2">
        {MOODS.map((name, i) => {
          const n = m.counts[4 - i] ?? 0;
          const pct = total ? Math.round((n / total) * 100) : 0;
          return (
            <li key={name} className="grid grid-cols-[3.5rem_1fr_2.5rem] items-center gap-2 text-sm">
              <span className="text-muted-foreground text-xs">{MOODS[4 - i]}</span>
              <HBar pct={pct} color={MOOD_COLOR[5 - i]} />
              <span className="text-right text-xs tabular-nums">{pct}%</span>
            </li>
          );
        })}
      </ul>
      {most >= 0 && <p className="text-muted-foreground text-xs">Most common: {MOODS[most]}</p>}
    </Block>
  );
}

function GameBlock({ d, isMonth }: { d: ReadyReview; isMonth: boolean }) {
  const g = d.game;
  return (
    <Block title="Game" sub="Quiet progress, kept for fun" wide>
      <dl className="grid grid-cols-3 gap-3">
        <div>
          <dt className="text-muted-foreground text-xs">XP earned</dt>
          <dd className="text-sm tabular-nums">{num(g.xp)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-xs">Level</dt>
          <dd className="text-sm">{g.levelStart === g.levelEnd ? g.levelEnd : `${g.levelStart} → ${g.levelEnd}`}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-xs">Longest XP streak</dt>
          <dd className="text-sm">
            {g.longestStreak} {g.longestStreak === 1 ? "day" : "days"}
          </dd>
        </div>
      </dl>
      <p className="text-muted-foreground text-xs">
        {g.badges.length
          ? `Badges earned this ${isMonth ? "month" : "year"}: ${g.badges.map((b) => b.name).join(", ")}`
          : `No new badges this ${isMonth ? "month" : "year"}.`}{" "}
        <Link href="/progress" className="underline underline-offset-4">
          All badges
        </Link>
      </p>
    </Block>
  );
}

function GoalsBlock({ d }: { d: ReadyReview }) {
  const done = d.goals.filter((g) => g.status === "done").length;
  return (
    <Block title="Year goals" sub={`${done} of ${d.goals.length} done`} wide>
      <ul className="grid gap-3 sm:grid-cols-2">
        {d.goals.map((g) => (
          <li key={g.id}>
            <Link href={`/goals/${g.id}`} className="grid gap-1.5 rounded-md p-1 hover:bg-muted">
              <span className="flex justify-between gap-2 text-sm">
                <span className={cn("truncate", g.status === "done" && "text-muted-foreground line-through")}>
                  {g.title}
                </span>
                <span className="shrink-0 text-muted-foreground text-xs tabular-nums">
                  {g.done} of {g.total} steps
                </span>
              </span>
              <HBar pct={(g.done / Math.max(1, g.total)) * 100} color="var(--ok)" />
            </Link>
          </li>
        ))}
      </ul>
    </Block>
  );
}

/** Shapes of the sections a ready review fills in, drawn faint so it's clear what comes later. */
const COMING = [
  { title: "Biggest changes", text: "From where you started to now", bars: null },
  { title: "Trackers, skills and habits", text: "Best month and longest streak", bars: [30, 55, 40, 70, 50, 85, 60] },
  { title: "Money", text: "In and out, savings rate, top categories", bars: [60, 45, 70, 35, 65, 50, 40] },
  { title: "Tasks, moods and goals", text: "What got done and how the days felt", bars: null },
];

/** Not enough days yet: the days as a habit grid that fills in, on the page itself rather than in a card. */
function ReviewWaiting({ logged, needed }: { logged: number; needed: number }) {
  const have = Math.min(logged, needed);
  const left = needed - have;
  return (
    <div className="grid gap-8 pt-1">
      <div className="grid items-start gap-5 sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-7">
        <div role="img" aria-label={`${have} of ${needed} days logged`} className="grid w-fit grid-cols-7 gap-1.5">
          {Array.from({ length: needed }, (_, i) => (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: fixed cells
              key={i}
              title={i < have ? "Logged" : i === have ? "Next: log something to fill it" : "Not yet"}
              className={cn(
                "size-[22px] rounded-[5px] bg-muted transition-transform hover:scale-110 motion-reduce:transition-none",
                i < have && "bg-habit",
                i === have && "bg-transparent ring-2 ring-habit ring-inset",
              )}
            />
          ))}
        </div>
        <div>
          <h2 className="font-semibold text-xl tracking-tight">
            {left <= 3
              ? `${left} more ${left === 1 ? "day" : "days"} and your review is ready`
              : `Your review fills in after ${needed} days`}
          </h2>
          <p className="mt-1.5 max-w-[56ch] text-muted-foreground text-sm leading-relaxed">
            A review needs at least {needed} days of entries to say anything true about change. Keep logging and it will
            appear here on its own.
          </p>
          <p className="mt-2.5 text-[13px] text-muted-foreground">
            <span className="font-semibold text-foreground tabular-nums">
              {have} of {needed}
            </span>{" "}
            days logged
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button asChild className="max-sm:h-11 max-sm:flex-1">
              <Link href="/trackers">Open Trackers</Link>
            </Button>
            <Button variant="outline" onClick={openQuickLog} className="max-sm:h-11 max-sm:flex-1">
              Quick log
            </Button>
          </div>
        </div>
      </div>
      <section aria-label="What you will see">
        <h3 className="mb-2.5 font-medium text-[13px] text-muted-foreground">What you will see</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          {COMING.map((c) => (
            <div
              key={c.title}
              className="grid gap-2.5 rounded-xl border border-dashed p-4 text-muted-foreground text-sm"
            >
              <div>
                <p className="font-medium text-foreground/80">{c.title}</p>
                <p className="mt-0.5">{c.text}</p>
              </div>
              {c.bars ? (
                <div className="flex h-11 items-end gap-1 opacity-60" aria-hidden="true">
                  {c.bars.map((h, i) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: fixed bars
                    <span key={i} className="flex-1 rounded-t-[3px] bg-muted" style={{ height: `${h}%` }} />
                  ))}
                </div>
              ) : (
                <div className="grid gap-2 opacity-70" aria-hidden="true">
                  <span className="h-2 w-[70%] rounded-full bg-muted" />
                  <span className="h-2 w-[45%] rounded-full bg-muted" />
                </div>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
