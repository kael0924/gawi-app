// Parses a task typed the way you'd say it: "Pay Meralco tomorrow 5pm p1 #bills every month".
// Pure and shared, so the web preview, the API and the later AI layer agree.

export type QuickAdd = {
  title: string;
  dueDate: string | null;
  dueTime: string | null;
  priority: 0 | 1 | 2 | 3;
  list: string | null;
  recurrence: string | null;
};

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const SHORT_WD = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const RR_DAY = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const weekday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();
const pad = (n: number) => String(n).padStart(2, "0");
const wdIndex = (w: string) => {
  const l = w.toLowerCase();
  const i = WEEKDAYS.indexOf(l);
  return i >= 0 ? i : SHORT_WD.indexOf(l.slice(0, 3));
};

export function parseQuickAdd(input: string, today: string): QuickAdd {
  let s = ` ${input.trim()} `;
  const out: QuickAdd = { title: "", dueDate: null, dueTime: null, priority: 0, list: null, recurrence: null };
  const take = (re: RegExp) => {
    const m = s.match(re);
    if (m) s = s.replace(m[0], " ");
    return m;
  };

  /** Runs `fn` on the first match of `re` and removes it from the text. */
  const rule = (re: RegExp, fn: (m: RegExpMatchArray) => void) => {
    const m = take(re);
    if (m) fn(m);
    return !!m;
  };
  const FREQ = { day: "DAILY", week: "WEEKLY", month: "MONTHLY", year: "YEARLY" } as const;

  // Repeat: "every 2 weeks", "every monday", "every month", "daily"
  rule(/\s(?:every|tuwing)\s+(\d+)\s+(day|week|month|year)s?\b/i, (m) => {
    out.recurrence = `FREQ=${FREQ[m[2]!.toLowerCase() as keyof typeof FREQ]};INTERVAL=${m[1]}`;
  }) ||
    rule(
      /\s(?:every|tuwing)\s+(sunday|monday|tuesday|wednesday|thursday|friday|saturday|sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)\b/i,
      (m) => {
        const i = wdIndex(m[1]!);
        out.recurrence = `FREQ=WEEKLY;BYDAY=${RR_DAY[i]}`;
        out.dueDate = nextWeekday(today, i, true);
      },
    ) ||
    rule(/\s(?:every\s+(day|week|month|year)|(daily|weekly|monthly|yearly))\b/i, (m) => {
      const w = (m[1] ?? m[2]!).toLowerCase();
      const f =
        w.startsWith("day") || w === "daily"
          ? "DAILY"
          : w.startsWith("week")
            ? "WEEKLY"
            : w.startsWith("month")
              ? "MONTHLY"
              : "YEARLY";
      out.recurrence = `FREQ=${f}`;
    });

  rule(/\s[p!]([1-3])\b/i, (m) => {
    out.priority = Number(m[1]) as 1 | 2 | 3;
  });
  rule(/\s#([\p{L}\p{N}_-]+)/u, (m) => {
    out.list = m[1]!;
  });

  // Time: 5pm, 5:30pm, 17:00
  rule(/\s(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i, (m) => {
    const h = (Number(m[1]) % 12) + (m[3]!.toLowerCase() === "pm" ? 12 : 0);
    out.dueTime = `${pad(h)}:${pad(Number(m[2] ?? 0))}`;
  }) ||
    rule(/\s(?:at\s+)?([01]?\d|2[0-3]):([0-5]\d)\b/, (m) => {
      out.dueTime = `${pad(Number(m[1]))}:${m[2]}`;
    });

  // Date (a weekday repeat already set one)
  const setDate = (d: string | null) => {
    out.dueDate = d;
  };
  if (!out.dueDate)
    rule(/\s(today|tonight|ngayon)\b/i, () => setDate(today)) ||
      rule(/\s(tomorrow|tmrw|tmr|bukas)\b/i, () => setDate(addDays(today, 1))) ||
      rule(/\sin\s+(\d+)\s+(day|week)s?\b/i, (m) =>
        setDate(addDays(today, Number(m[1]) * (m[2]!.toLowerCase() === "week" ? 7 : 1))),
      ) ||
      rule(/\snext\s+week\b/i, () => setDate(nextWeekday(today, 1, false))) ||
      rule(
        /\s(?:on\s+|next\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday|sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)\b/i,
        (m) => setDate(nextWeekday(today, wdIndex(m[1]!), false)),
      ) ||
      rule(/\s(?:on\s+)?(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})\b/i, (m) =>
        setDate(monthDay(today, MONTHS.indexOf(m[1]!.toLowerCase().slice(0, 3)), Number(m[2]))),
      ) ||
      rule(/\s(?:on\s+)?(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\b/i, (m) =>
        setDate(monthDay(today, MONTHS.indexOf(m[2]!.toLowerCase().slice(0, 3)), Number(m[1]))),
      );

  if (out.dueTime && !out.dueDate) out.dueDate = today;
  if (out.recurrence && !out.dueDate) out.dueDate = today;
  out.title = s.replace(/\s+/g, " ").trim();
  return out;
}

/** Next given weekday after today (or today itself when allowed). */
function nextWeekday(today: string, wd: number, allowToday: boolean) {
  let diff = (wd - weekday(today) + 7) % 7;
  if (diff === 0 && !allowToday) diff = 7;
  return addDays(today, diff);
}

/** "Dec 28" → this year, or next year if that day has passed. */
function monthDay(today: string, month: number, day: number) {
  const y = Number(today.slice(0, 4));
  const candidate = `${y}-${pad(month + 1)}-${pad(day)}`;
  const valid = new Date(`${candidate}T00:00:00Z`).getUTCMonth() === month;
  if (!valid) return null;
  return candidate < today ? `${y + 1}-${pad(month + 1)}-${pad(day)}` : candidate;
}
