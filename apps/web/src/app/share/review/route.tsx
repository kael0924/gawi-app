// "Share as image" for the Review page (PLAN: server-rendered, money amounts hidden unless asked for).
// Reads the same review the page shows, with the caller's own session, so it can only picture data they can see.

import { formatPesos } from "@gawi/validation";
import { ImageResponse } from "next/og";
import { MARK_CELLS } from "@/components/brand/gawi-mark";

type Review = {
  ready: boolean;
  from: string;
  to: string;
  end: string;
  finished: boolean;
  personal: boolean;
  habits: { name: string; kept: number; scheduled: number; pct: number | null; longest: number; unit: string }[];
  money: { income: number; spent: number; saved: number; rate: number | null };
  tasks: { completed: number; bars: { key: string; n: number }[] };
  game: { xp: number; levelStart: number; levelEnd: number; longestStreak: number; badges: unknown[] };
  goals: { status: string }[];
};

const THEMES = {
  light: {
    bg: "#ffffff",
    fg: "#09090b",
    muted: "#67676f",
    border: "#e4e4e7",
    cell0: "#ebedf0",
    cell: "#40c463",
    xp: "#f59e0b",
  },
  dark: {
    bg: "#0a0a0a",
    fg: "#fafafa",
    muted: "#a1a1aa",
    border: "#232326",
    cell0: "#27272a",
    cell: "#26a641",
    xp: "#fbbf24",
  },
};

const day = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const isDate = (s: string | null): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
const n = (v: number) => new Intl.NumberFormat("en-US").format(Math.round(v));
/** Amounts are stored in centavos; whole pesos read better in a picture. */
const pesos = (c: number) => formatPesos(Math.round(c / 100) * 100).replace(/\.00$/, "");

export async function GET(req: Request) {
  const url = new URL(req.url);
  const ws = url.searchParams.get("ws") ?? "";
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  if (!/^[0-9a-f-]{36}$/i.test(ws) || !isDate(from) || !isDate(to)) return new Response("Bad request", { status: 400 });
  const money = url.searchParams.get("money") === "1";
  const t = THEMES[url.searchParams.get("theme") === "dark" ? "dark" : "light"];

  // Locally the API runs on its own port (API_ORIGIN); on Vercel it's served from this origin.
  const api = process.env.API_ORIGIN ?? url.origin;
  const res = await fetch(`${api}/api/w/${ws}/review?from=${from}&to=${to}`, {
    headers: { cookie: req.headers.get("cookie") ?? "" },
    cache: "no-store",
  });
  if (!res.ok) return new Response(res.status === 401 ? "Sign in first" : "Review not found", { status: res.status });
  const r = (await res.json()) as Review;
  if (!r.ready) return new Response("Not enough data for a review yet", { status: 409 });

  const oneMonth = from.slice(0, 7) === to.slice(0, 7);
  const monthName = new Date(`${from}T00:00:00Z`).toLocaleString("en-US", { month: "long", timeZone: "UTC" });
  const title = oneMonth ? `My ${monthName} ${from.slice(0, 4)}` : `My ${from.slice(0, 4)}`;
  const done = r.goals.filter((g) => g.status === "done").length;
  const habit = [...r.habits].sort((a, b) => b.longest - a.longest)[0];
  const stats: [string, string][] = [
    ["Tasks done", n(r.tasks.completed)],
    ["Longest streak", `${n(r.game.longestStreak)} days`],
    ["XP earned", n(r.game.xp)],
    [
      "Level",
      r.game.levelEnd > r.game.levelStart ? `${r.game.levelStart} to ${r.game.levelEnd}` : `${r.game.levelEnd}`,
    ],
  ];
  if (r.personal && r.goals.length) stats.push(["Year goals done", `${done} of ${r.goals.length}`]);
  stats.push(["Badges earned", n(r.game.badges.length)]);
  if (habit && habit.longest > 0)
    stats.push([`Best habit: ${habit.name}`, `${n(habit.longest)} ${habit.unit}s in a row`]);
  if (money) {
    if (r.money.saved > 0) stats.push(["Saved", pesos(r.money.saved)]);
    if (r.money.rate !== null) stats.push(["Savings rate", `${Math.round(r.money.rate)}%`]);
  }
  // A year always shows all 12 months, so one busy month doesn't fill the whole strip.
  const byKey = new Map(r.tasks.bars.map((b) => [b.key.slice(0, 7), b.n]));
  const bars = oneMonth
    ? r.tasks.bars
    : Array.from({ length: 12 }, (_, i) => {
        const key = `${from.slice(0, 4)}-${String(i + 1).padStart(2, "0")}`;
        return { key, n: byKey.get(key) ?? 0 };
      });
  const max = Math.max(1, ...bars.map((b) => b.n));

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        background: t.bg,
        color: t.fg,
        padding: 80,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
        <Tile />
        <span style={{ fontSize: 34, letterSpacing: -0.5 }}>Gawi</span>
      </div>
      <div style={{ display: "flex", flexDirection: "column", marginTop: 72 }}>
        <span style={{ fontSize: 96, letterSpacing: -3, lineHeight: 1 }}>{title}</span>
        <span style={{ fontSize: 36, color: t.muted, marginTop: 18 }}>
          {r.finished ? "A look back at what I kept up." : `So far, up to ${day(r.end)}.`}
        </span>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", marginTop: 56, borderTop: `2px solid ${t.border}` }}>
        {stats.slice(0, 8).map(([label, value]) => (
          <div
            key={label}
            style={{
              display: "flex",
              flexDirection: "column",
              width: "50%",
              padding: "24px 0",
              borderBottom: `2px solid ${t.border}`,
            }}
          >
            <span style={{ fontSize: 28, color: t.muted }}>{label}</span>
            <span style={{ fontSize: 54, letterSpacing: -1.5, marginTop: 6 }}>{value}</span>
          </div>
        ))}
      </div>
      <div style={{ display: "flex", flexDirection: "column", marginTop: "auto", paddingTop: 40, gap: 16 }}>
        <span style={{ fontSize: 26, color: t.muted }}>Tasks done, {oneMonth ? "week by week" : "month by month"}</span>
        <div style={{ display: "flex", alignItems: "flex-end", gap: 10, height: 120 }}>
          {bars.map((b, i) => (
            <div
              // biome-ignore lint/suspicious/noArrayIndexKey: bars are fixed and ordered
              key={i}
              style={{
                flex: 1,
                height: `${Math.max(8, (b.n / max) * 120)}px`,
                background: b.n ? t.cell : t.cell0,
                borderRadius: 6,
              }}
            />
          ))}
        </div>
        <span style={{ fontSize: 24, color: t.muted, marginTop: 20 }}>gawi.forgeplayground.com</span>
      </div>
    </div>,
    {
      width: 1080,
      height: 1350,
      headers: {
        "Cache-Control": "private, no-store",
        "Content-Disposition": `inline; filename="gawi-${title.toLowerCase().replace(/\s+/g, "-")}.png"`,
      },
    },
  );
}

/** The approved app tile: dark rounded square with the green habit-grid "g" (components/brand/gawi-mark.tsx). */
function Tile() {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        width: 64,
        height: 64,
        borderRadius: 14,
        background: "#18181b",
      }}
    >
      <svg viewBox="0 0 64 64" width={50} height={50} aria-hidden="true">
        {MARK_CELLS.map((c) => (
          <rect key={`${c.x}-${c.y}`} x={c.x} y={c.y} width={7.2} height={7.2} rx={1.6} fill={c.shade} />
        ))}
      </svg>
    </div>
  );
}
