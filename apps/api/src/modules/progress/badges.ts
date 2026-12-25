// Badge catalogue. Every badge is worked out from the user's XP ledger, which is already per user and covers
// every workspace, so nothing here reads module data. Badges are optional goals: they never expire and are kept
// once earned, even if the XP behind them is later taken back.
import { addDays } from "../../lib/dates.ts";
import { XP, xpForNext } from "../../lib/xp.ts";

/** One row per day and source type from xp_events. */
export type DayRow = { day: string; source: string; n: number; xp: number; big: number };

export type BadgeState = { value: number; target: number; earnedOn: string | null };
type Def = { key: string; name: string; how: string; check: (a: Agg, today: string) => BadgeState };

export type Agg = {
  /** Sorted active days. */
  days: string[];
  /** Day → rows for that day. */
  byDay: Map<string, DayRow[]>;
};

/** First day the running total of `pick` reaches `target`. */
function countBadge(a: Agg, target: number, pick: (r: DayRow) => number): BadgeState {
  let total = 0;
  for (const d of a.days) {
    for (const r of a.byDay.get(d) ?? []) total += pick(r);
    if (total >= target) {
      let all = 0;
      for (const dd of a.days) for (const r of a.byDay.get(dd) ?? []) all += pick(r);
      return { value: Math.min(all, target), target, earnedOn: d };
    }
  }
  return { value: total, target, earnedOn: null };
}

function streakBadge(a: Agg, target: number, today: string): BadgeState {
  let run = 0;
  let best = 0;
  let prev: string | null = null;
  for (const d of a.days) {
    run = prev && addDays(prev, 1) === d ? run + 1 : 1;
    prev = d;
    best = Math.max(best, run);
    if (run >= target) return { value: target, target, earnedOn: d };
  }
  // Progress shows the streak still alive today (or yesterday), so a broken one reads as a fresh start.
  const alive = prev && (prev === today || prev === addDays(today, -1)) ? run : 0;
  return { value: Math.max(alive, 0), target, earnedOn: null };
}

/** Total XP needed to reach a level from zero. */
const xpToReach = (level: number) => {
  let t = 0;
  for (let l = 1; l < level; l++) t += xpForNext(l);
  return t;
};

const ofSource = (s: string) => (r: DayRow) => (r.source === s ? r.n : 0);
/** Rows are one per day and source, so this counts days. Used where XP per day is capped. */
const daysOf = (s: string) => (r: DayRow) => (r.source === s ? 1 : 0);

export const BADGES: Def[] = [
  {
    key: "first-xp",
    name: "First step",
    how: "Log anything, finish a task or write in your diary.",
    check: (a) => countBadge(a, 1, (r) => r.n),
  },
  { key: "streak-7", name: "One week", how: "Earn XP 7 days in a row.", check: (a, t) => streakBadge(a, 7, t) },
  { key: "streak-30", name: "30-day logger", how: "Earn XP 30 days in a row.", check: (a, t) => streakBadge(a, 30, t) },
  {
    key: "streak-100",
    name: "100-day streak",
    how: "Earn XP 100 days in a row.",
    check: (a, t) => streakBadge(a, 100, t),
  },
  {
    key: "goal-met-30",
    name: "Goal keeper",
    how: "Meet one of your own daily goals 30 times.",
    check: (a) => countBadge(a, 30, ofSource("goal_met")),
  },
  {
    key: "tasks-100",
    name: "Task finisher",
    how: "Finish 100 tasks.",
    check: (a) => countBadge(a, 100, ofSource("task_done")),
  },
  {
    key: "diary-30",
    name: "Diary habit",
    how: "Write in your diary or log a mood on 30 days.",
    check: (a) => countBadge(a, 30, ofSource("diary")),
  },
  {
    key: "food-days-30",
    name: "Food logger",
    how: "Log food on 30 days.",
    check: (a) => countBadge(a, 30, daysOf("food_log")),
  },
  {
    key: "money-days-30",
    name: "Money tracker",
    how: "Record an expense or income on 30 days.",
    check: (a) => countBadge(a, 30, daysOf("money_tx")),
  },
  {
    key: "goal-done",
    name: "Goal reached",
    how: "Finish a year goal.",
    check: (a) => countBadge(a, 1, ofSource("goal_done")),
  },
  {
    key: "big-goal",
    name: "Big goal done",
    how: "Finish a Big year goal.",
    check: (a) => countBadge(a, 1, (r) => r.big),
  },
  {
    key: "level-5",
    name: "Level 5",
    how: `Reach level 5 (${xpToReach(5).toLocaleString("en-US")} XP).`,
    check: (a) => countBadge(a, xpToReach(5), (r) => r.xp),
  },
  {
    key: "level-10",
    name: "Level 10",
    how: `Reach level 10 (${xpToReach(10).toLocaleString("en-US")} XP).`,
    check: (a) => countBadge(a, xpToReach(10), (r) => r.xp),
  },
  {
    key: "year",
    name: "A year with Gawi",
    how: "Keep using Gawi a whole year after your first day.",
    check: (a, today) => {
      const first = a.days[0];
      if (!first) return { value: 0, target: 365, earnedOn: null };
      const mark = addDays(first, 365);
      const hit = a.days.find((d) => d >= mark) ?? null;
      const span = Math.round((Date.parse(today) - Date.parse(first)) / 86_400_000);
      return { value: hit ? 365 : Math.min(364, Math.max(0, span)), target: 365, earnedOn: hit };
    },
  },
];

/** The big-goal bonus amount, used to spot Big goals in the ledger. */
export const BIG_GOAL_XP = XP.goalDone.big;
