"use client";
import { ChartColumn, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, XAxis, YAxis } from "recharts";
import { PersonalOnly } from "@/components/common/personal-only";
import { useWorkspace } from "@/components/shell/workspace-context";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { type ChartConfig, ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { Skeleton } from "@/components/ui/skeleton";
import { addDaysLocal, longDate, num, shortDate } from "@/lib/format";
import { useToday } from "@/lib/use-today";
import { mealNow, SourceBadge } from "./add-food-dialog";
import { type FoodWeek, useFoodWeek, useRepeatLog } from "./api";
import { FoodCredits, FoodTabs } from "./food-view";

const config = { kcal: { label: "Calories", color: "var(--d-food)" } } satisfies ChartConfig;

const weekday = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("en-US", { weekday: "short" });

export function FoodWeekView() {
  const { workspace } = useWorkspace();
  const today = useToday();
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  if (workspace && workspace.kind !== "personal") return <PersonalOnly what="Meals and calories" />;
  const ws = workspace?.id;
  if (!ws || !today) return <Skeleton className="mx-auto h-[60svh] w-full max-w-5xl rounded-xl" />;
  const raw = params.get("end");
  const end = raw && /^\d{4}-\d{2}-\d{2}$/.test(raw) && raw < today ? raw : today;
  const go = (d: string) => router.replace(d >= today ? pathname : `${pathname}?end=${d}`, { scroll: false });
  return <Week ws={ws} end={end} today={today} go={go} />;
}

function Week({ ws, end, today, go }: { ws: string; end: string; today: string; go: (d: string) => void }) {
  const q = useFoodWeek(ws, end);
  const w = q.data;
  const range = w ? `${shortDate(w.start)} to ${shortDate(w.end)}` : "";
  return (
    <div className="mx-auto grid w-full max-w-5xl grid-cols-[minmax(0,1fr)] gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-semibold text-2xl tracking-tight">Food</h1>
          <p className="text-muted-foreground text-sm">{range || "\u00a0"}</p>
        </div>
        <FoodTabs active="week" />
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon" aria-label="Previous week" onClick={() => go(addDaysLocal(end, -7))}>
            <ChevronLeft />
          </Button>
          <span className="min-w-24 text-center font-medium text-sm">{end === today ? "This week" : range}</span>
          <Button
            variant="outline"
            size="icon"
            aria-label="Next week"
            disabled={end >= today}
            onClick={() => go(addDaysLocal(end, 7))}
          >
            <ChevronRight />
          </Button>
        </div>
      </header>
      {!w ? (
        <Skeleton className="h-80 rounded-xl" />
      ) : w.loggedDays < 3 ? (
        <Card className="grid justify-items-center gap-3 px-6 py-12 text-center">
          <div className="grid size-10 place-items-center rounded-full border text-muted-foreground">
            <ChartColumn className="size-5" />
          </div>
          <p className="font-medium">Your week appears after 3 logged days</p>
          <p className="max-w-sm text-muted-foreground text-sm">
            {w.loggedDays === 0
              ? "Nothing logged in these 7 days yet."
              : `${w.loggedDays} of 7 days logged so far. A few days show the rhythm better than one.`}
          </p>
        </Card>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
          <WeekChart w={w} today={today} />
          <TopFoods ws={ws} w={w} today={today} />
        </div>
      )}
      <FoodCredits />
    </div>
  );
}

function WeekChart({ w, today }: { w: FoodWeek; today: string }) {
  const data = w.days.map((d) => ({ ...d, label: weekday(d.date) }));
  const over = w.goal ? w.days.filter((d) => d.count > 0 && d.date !== today && d.kcal > w.goal!).length : 0;
  return (
    <Card className="grid gap-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-medium">Calories per day</h2>
          <p className="text-muted-foreground text-sm">
            {w.goal
              ? `Dashed line is your goal, ${num(w.goal)} kcal. Striped bars are over it.`
              : "Set a daily goal on the Day view to see it here"}
          </p>
        </div>
        <div className="text-right">
          <p className="font-semibold text-2xl tabular-nums">{w.average != null ? num(w.average) : "–"}</p>
          <p className="text-muted-foreground text-xs">average kcal a day</p>
        </div>
      </div>
      <ChartContainer config={config} className="aspect-auto h-56 w-full">
        <BarChart data={data} margin={{ left: 4, right: 8, top: 8 }} accessibilityLayer>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} />
          <YAxis width={44} tickLine={false} axisLine={false} />
          {w.goal != null && <ReferenceLine y={w.goal} strokeDasharray="4 4" stroke="var(--muted-foreground)" />}
          <ChartTooltip
            content={
              <ChartTooltipContent
                labelFormatter={(_l, p) => longDate(String(p?.[0]?.payload?.date ?? ""))}
                formatter={(v) => `${num(Number(v))} kcal`}
              />
            }
          />
          <defs>
            {/* Over the goal: striped, so it reads without relying on colour. */}
            <pattern id="food-over" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="6" height="6" fill="var(--color-kcal)" fillOpacity={0.35} />
              <rect width="3" height="6" fill="var(--color-kcal)" />
            </pattern>
          </defs>
          <Bar dataKey="kcal" radius={2}>
            {data.map((d) => (
              <Cell
                key={d.date}
                fill={w.goal && d.kcal > w.goal ? "url(#food-over)" : "var(--color-kcal)"}
                fillOpacity={d.date === today ? 0.45 : 1}
              />
            ))}
          </Bar>
        </BarChart>
      </ChartContainer>
      <p className="text-muted-foreground text-xs">
        The average counts{" "}
        {w.days.some((d) => d.date === today) ? "finished days only, not today" : "days with food logged"}.
        {w.goal ? ` ${over === 0 ? "No day" : over === 1 ? "1 day" : `${over} days`} over the goal.` : ""} Today's bar
        is lighter while the day is still going.
      </p>
    </Card>
  );
}

function TopFoods({ ws, w, today }: { ws: string; w: FoodWeek; today: string }) {
  const repeat = useRepeatLog(ws);
  return (
    <Card className="gap-0 p-0">
      <div className="border-b px-5 py-4">
        <h2 className="font-medium">Most logged foods</h2>
        <p className="text-muted-foreground text-sm">These 7 days. Log one again for today in one tap.</p>
      </div>
      <ul className="py-1">
        {w.top.map((t) => (
          <li key={t.last.id} className="flex min-w-0 items-center gap-3 px-5 py-2">
            <span className="grid min-w-0 flex-1 gap-0.5">
              <span className="truncate text-sm">{t.last.name}</span>
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground text-xs">
                {t.times}× · last {t.last.amountText}
                <SourceBadge source={t.last.source} />
              </span>
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={repeat.isPending}
              aria-label={`Log ${t.last.name} again`}
              onClick={() => repeat.mutate({ id: t.last.id, date: today, meal: mealNow() })}
            >
              <Plus /> Log again
            </Button>
          </li>
        ))}
      </ul>
    </Card>
  );
}
