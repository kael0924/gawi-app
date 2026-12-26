"use client";
import {
  ACTIVITY_LEVELS,
  type ActivityLevel,
  type BodyProfile,
  estimateMaintenance,
  KCAL_PER_KG,
} from "@gawi/validation";
import { ChevronLeft, Flame } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, XAxis, YAxis } from "recharts";
import { PersonalOnly } from "@/components/common/personal-only";
import { DetailSkeleton } from "@/components/common/skeletons";
import { useWorkspace } from "@/components/shell/workspace-context";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { type ChartConfig, ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { type FoodBalance, useFoodBalance, useSaveMaintenance } from "@/features/food/api";
import { longDate, shortDate } from "@/lib/format";
import { useToday } from "@/lib/use-today";
import { cn } from "@/lib/utils";

const kcal = (n: number) => Math.round(Math.abs(n)).toLocaleString("en-US");

/** "500 under" / "300 over" maintenance; a balance is positive when under. */
export function balanceWords(b: number) {
  if (Math.abs(b) < 1) return "Right at maintenance";
  return b > 0 ? `${kcal(b)} kcal under` : `${kcal(b)} kcal over`;
}

export function CaloriesView() {
  const { workspace } = useWorkspace();
  const ws = workspace?.id;
  const today = useToday();
  const q = useFoodBalance(ws, today || undefined);
  const [editing, setEditing] = useState(false);

  if (workspace && workspace.kind !== "personal") return <PersonalOnly what="Trackers" />;
  if (!ws || q.isPending) return <DetailSkeleton grid />;
  if (q.isError) return <p className="text-muted-foreground text-sm">{q.error.message}</p>;
  const b = q.data;
  const setUp = b.maintenanceKcal !== null;

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-5">
      <div>
        <Link
          href="/trackers"
          className="mb-2 inline-flex items-center gap-1 text-muted-foreground text-sm hover:text-foreground"
        >
          <ChevronLeft className="size-4" /> Trackers
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="flex items-center gap-2 font-semibold text-2xl tracking-tight">
              <span className="size-2.5 rounded-full bg-food" />
              Calories
            </h1>
            <p className="text-muted-foreground text-sm">
              What you log in Food, against the calories that keep your weight steady.
            </p>
          </div>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" asChild>
              <Link href="/food">Log food</Link>
            </Button>
            {setUp && !editing && (
              <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
                Change maintenance
              </Button>
            )}
          </div>
        </div>
      </div>

      {(!setUp || editing) && (
        <MaintenanceForm ws={ws} b={b} today={today} onDone={() => setEditing(false)} canCancel={setUp} />
      )}
      {setUp && <Summary b={b} today={today} />}
    </div>
  );
}

function Summary({ b, today }: { b: FoodBalance; today: string }) {
  const m = b.maintenanceKcal!;
  const now = b.days.find((d) => d.date === today);
  const eaten = now?.kcal ?? 0;
  const left = m - eaten;
  const shown = b.days.slice(7);
  const config = { balance: { label: "Balance", color: "var(--ok)" } } satisfies ChartConfig;
  const series = shown.map((d) => ({ ...d, balance: d.balance ?? 0 }));
  const w = b.week;

  return (
    <>
      <Card className="grid gap-0 overflow-hidden p-0 sm:grid-cols-3 sm:divide-x">
        <Stat label="Eaten today" value={`${kcal(eaten)}`} unit="kcal" note={`Maintenance ${kcal(m)} kcal`} />
        <Stat
          label={left >= 0 ? "Left today" : "Over today"}
          value={kcal(left)}
          unit="kcal"
          note={left >= 0 ? "Before you reach maintenance" : "Past maintenance so far"}
          tone={left >= 0 ? "ok" : "warn"}
        />
        <Stat
          label="Last 7 days"
          value={w.days ? kcal(w.balance) : "–"}
          unit={w.days ? (w.balance >= 0 ? "kcal deficit" : "kcal surplus") : ""}
          note={
            w.days
              ? `About ${Math.abs(w.kg).toLocaleString("en-US", { maximumFractionDigits: 2 })} kg ${w.balance >= 0 ? "lost" : "gained"} over ${w.days} logged ${w.days === 1 ? "day" : "days"}`
              : "Log full days in Food to see your weekly balance"
          }
          tone={w.days ? (w.balance >= 0 ? "ok" : "warn") : undefined}
        />
      </Card>

      <Card className="gap-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-medium text-sm">Daily balance</h2>
          <p className="text-muted-foreground text-xs">Above the line: under maintenance. Below: over.</p>
        </div>
        {series.some((d) => d.logged) ? (
          <ChartContainer config={config} className="aspect-auto h-56 w-full">
            <BarChart data={series} margin={{ left: 4, right: 12, top: 8 }}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="date" tickFormatter={shortDate} tickLine={false} axisLine={false} minTickGap={24} />
              <YAxis width={48} tickLine={false} axisLine={false} />
              <ReferenceLine y={0} stroke="var(--muted-foreground)" />
              <ChartTooltip
                content={
                  <ChartTooltipContent
                    labelFormatter={(l) => longDate(String(l))}
                    formatter={(_v, _n, item) => {
                      const d = item.payload as (typeof series)[number];
                      if (!d.logged) return "Nothing logged";
                      return `${kcal(d.kcal)} kcal eaten · ${balanceWords(d.balance)}${d.partial ? " so far" : ""}`;
                    }}
                  />
                }
              />
              <Bar dataKey="balance" radius={3}>
                {series.map((d) => (
                  <Cell
                    key={d.date}
                    fill={d.balance >= 0 ? "var(--ok)" : "var(--warn)"}
                    fillOpacity={d.partial ? 0.45 : 1}
                  />
                ))}
              </Bar>
            </BarChart>
          </ChartContainer>
        ) : (
          <p className="px-2 py-10 text-center text-muted-foreground text-sm">
            Nothing logged this week. Your balance shows here once you log meals in Food.
          </p>
        )}
        <p className="text-muted-foreground text-xs">
          Today's bar is lighter because the day isn't over. Days with nothing logged are left out of the week. About{" "}
          {KCAL_PER_KG.toLocaleString("en-US")} kcal under maintenance is roughly 1 kg of body weight; real results
          vary.
        </p>
      </Card>
    </>
  );
}

function Stat({
  label,
  value,
  unit,
  note,
  tone,
}: {
  label: string;
  value: string;
  unit: string;
  note: string;
  tone?: "ok" | "warn";
}) {
  return (
    <div className="grid content-start gap-1 border-t px-5 py-4 first:border-t-0 sm:border-t-0">
      <span className="text-muted-foreground text-xs">{label}</span>
      <span
        className={cn(
          "font-semibold text-[26px] leading-tight tracking-tight tabular-nums",
          tone === "ok" && "text-ok",
          tone === "warn" && "text-warn",
        )}
      >
        {value}
        {unit && <small className="ml-1 font-normal text-muted-foreground text-sm tracking-normal">{unit}</small>}
      </span>
      <span className="text-muted-foreground text-xs">{note}</span>
    </div>
  );
}

const ACTIVITY = Object.entries(ACTIVITY_LEVELS) as [ActivityLevel, (typeof ACTIVITY_LEVELS)[ActivityLevel]][];

function MaintenanceForm({
  ws,
  b,
  today,
  onDone,
  canCancel,
}: {
  ws: string;
  b: FoodBalance;
  today: string;
  onDone: () => void;
  canCancel: boolean;
}) {
  const save = useSaveMaintenance(ws);
  const p = b.bodyProfile as BodyProfile | null;
  const [mode, setMode] = useState<"estimate" | "own">(p || !b.maintenanceKcal ? "estimate" : "own");
  const [sex, setSex] = useState<BodyProfile["sex"] | "">(p?.sex ?? "");
  const [birthYear, setBirthYear] = useState(p ? String(p.birthYear) : "");
  const [height, setHeight] = useState(p ? String(p.heightCm) : "");
  const [activity, setActivity] = useState<ActivityLevel>(p?.activity ?? "light");
  const [weight, setWeight] = useState(b.weightKg ? String(b.weightKg) : "");
  const [own, setOwn] = useState(b.maintenanceKcal ? String(b.maintenanceKcal) : "");

  const year = Number(today.slice(0, 4)) || new Date().getFullYear();
  const profile =
    sex && Number(birthYear) >= 1900 && Number(birthYear) <= year - 13 && Number(height) >= 100 && Number(height) <= 250
      ? { sex, birthYear: Number(birthYear), heightCm: Number(height), activity }
      : null;
  const kg = Number(weight);
  const estimate = profile && kg >= 25 && kg <= 400 ? estimateMaintenance(profile, kg, year) : null;
  const ownValue = Math.round(Number(own.replace(/,/g, "")));
  const ownValid = ownValue >= 800 && ownValue <= 6000;
  const value = mode === "estimate" ? estimate : ownValid ? ownValue : null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!value) return;
    save.mutate(
      { maintenanceKcal: value, bodyProfile: mode === "estimate" ? profile : (p ?? null) },
      { onSuccess: onDone },
    );
  };

  return (
    <Card className="gap-0 overflow-hidden p-0">
      <form onSubmit={submit} className="grid md:grid-cols-[minmax(0,1fr)_260px]">
        <div className="grid gap-4 p-5">
          <div>
            <h2 className="font-medium">Your maintenance calories</h2>
            <p className="text-muted-foreground text-sm">
              The calories a day that keep your weight where it is. Eat under it for a deficit.
            </p>
          </div>
          <ToggleGroup
            type="single"
            variant="outline"
            value={mode}
            onValueChange={(v) => v && setMode(v as typeof mode)}
            className="w-full sm:w-auto"
          >
            <ToggleGroupItem value="estimate" className="flex-1 sm:flex-none sm:px-4">
              Work it out for me
            </ToggleGroupItem>
            <ToggleGroupItem value="own" className="flex-1 sm:flex-none sm:px-4">
              I know my number
            </ToggleGroupItem>
          </ToggleGroup>

          {mode === "estimate" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label id="cal-sex">Body</Label>
                <ToggleGroup
                  type="single"
                  variant="outline"
                  aria-labelledby="cal-sex"
                  value={sex}
                  onValueChange={(v) => setSex(v as BodyProfile["sex"])}
                  className="w-full"
                >
                  <ToggleGroupItem value="female" className="flex-1">
                    Female
                  </ToggleGroupItem>
                  <ToggleGroupItem value="male" className="flex-1">
                    Male
                  </ToggleGroupItem>
                </ToggleGroup>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="cal-year">Birth year</Label>
                <Input
                  id="cal-year"
                  inputMode="numeric"
                  placeholder="1995"
                  value={birthYear}
                  onChange={(e) => setBirthYear(e.target.value)}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="cal-h">Height (cm)</Label>
                <Input
                  id="cal-h"
                  inputMode="decimal"
                  placeholder="160"
                  value={height}
                  onChange={(e) => setHeight(e.target.value)}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="cal-w">Weight (kg)</Label>
                <Input
                  id="cal-w"
                  inputMode="decimal"
                  placeholder="60"
                  value={weight}
                  onChange={(e) => setWeight(e.target.value)}
                />
                <span className="text-muted-foreground text-xs">
                  {b.weightKg ? "From your Weight tracker." : "Add a Weight tracker to keep this up to date."}
                </span>
              </div>
              <div className="grid gap-1.5 sm:col-span-2">
                <Label htmlFor="cal-act">How active you are</Label>
                <Select value={activity} onValueChange={(v) => setActivity(v as ActivityLevel)}>
                  <SelectTrigger id="cal-act" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ACTIVITY.map(([k, a]) => (
                      <SelectItem key={k} value={k}>
                        {a.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          ) : (
            <div className="grid gap-1.5 sm:max-w-56">
              <Label htmlFor="cal-own">Calories a day</Label>
              <Input
                id="cal-own"
                inputMode="numeric"
                placeholder="2,000"
                value={own}
                onChange={(e) => setOwn(e.target.value)}
              />
              <span className="text-muted-foreground text-xs">From a coach, a dietitian or your own tracking.</span>
            </div>
          )}
        </div>

        <div className="grid content-between gap-4 border-t bg-muted/40 p-5 md:border-t-0 md:border-l">
          <div className="grid gap-1">
            <span className="text-muted-foreground text-xs">Maintenance</span>
            <span className="flex items-baseline gap-1 font-semibold text-3xl tracking-tight tabular-nums">
              <Flame className="size-5 self-center text-food" />
              {value ? kcal(value) : "–"}
              <small className="font-normal text-muted-foreground text-sm tracking-normal">kcal a day</small>
            </span>
            <span className="text-muted-foreground text-xs">
              {mode === "estimate"
                ? value
                  ? "Estimated with the Mifflin-St Jeor formula. Real needs can differ by a few hundred."
                  : "Fill in the details to see your estimate."
                : ownValid || !own
                  ? "Your own number, used as is."
                  : "Between 800 and 6,000."}
            </span>
          </div>
          <div className="flex gap-2">
            {canCancel && (
              <Button type="button" variant="outline" onClick={onDone}>
                Cancel
              </Button>
            )}
            <Button type="submit" className="flex-1" disabled={!value || save.isPending}>
              {save.isPending ? "Saving…" : "Save"}
            </Button>
          </div>
        </div>
      </form>
    </Card>
  );
}

/** The Calories entry on the Trackers page: today's numbers at a glance, or a nudge to set it up. */
export function CaloriesCard({ ws }: { ws: string }) {
  const today = useToday();
  const q = useFoodBalance(ws, today || undefined);
  const b = q.data;
  const m = b?.maintenanceKcal ?? null;
  const eaten = b?.days.find((d) => d.date === today)?.kcal ?? 0;
  return (
    <Link
      href="/trackers/calories"
      className="group block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Card className="flex-row flex-wrap items-center justify-between gap-x-6 gap-y-2 p-4 transition-colors group-hover:bg-muted/40">
        <div className="min-w-0">
          <span className="inline-flex items-center gap-2 font-medium text-sm">
            <span className="size-2 rounded-full bg-food" /> Calories
          </span>
          <p className="text-muted-foreground text-xs">
            {m === null
              ? "Set your maintenance calories to see your deficit from what you log in Food."
              : `${kcal(eaten)} of ${kcal(m)} kcal eaten today · ${balanceWords(m - eaten)} so far`}
          </p>
        </div>
        {b && m !== null && b.week.days > 0 ? (
          <span className={cn("text-sm tabular-nums", b.week.balance >= 0 ? "text-ok" : "text-warn")}>
            {kcal(b.week.balance)} kcal {b.week.balance >= 0 ? "deficit" : "surplus"} this week
          </span>
        ) : (
          <span className="text-muted-foreground text-sm group-hover:text-foreground">
            {m === null ? "Set up" : "Open"}
          </span>
        )}
      </Card>
    </Link>
  );
}
