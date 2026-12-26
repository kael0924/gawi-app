"use client";
import { ArrowRight, ChevronLeft, Minus, MoreHorizontal, Pencil, Trash2, TrendingDown, TrendingUp } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, XAxis, YAxis } from "recharts";
import { DateField } from "@/components/common/date-field";
import { Empty } from "@/components/common/empty";
import { PersonalOnly } from "@/components/common/personal-only";
import { DetailSkeleton } from "@/components/common/skeletons";
import { useWorkspace } from "@/components/shell/workspace-context";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { type ChartConfig, ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { TrackerReminders } from "@/features/reminders/reminders";
import { longDate, shortDate, signed, time } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useDeleteEntry, useDeleteTracker, useTrackerDetail, useUpdateTracker } from "./api";
import { colorOf, fmt, formatValue, goalText } from "./display";
import { type EditingEntry, LogDialog } from "./log-dialog";
import { TrackerForm } from "./tracker-form";

const RANGES = ["30", "90", "365"] as const;

export function TrackerDetailView() {
  const { id } = useParams<{ id: string }>();
  const { workspace } = useWorkspace();
  const router = useRouter();
  const ws = workspace?.id;
  const [range, setRange] = useState<(typeof RANGES)[number]>("90");
  const [baseline, setBaseline] = useState<"first" | "year" | "custom">("first");
  const [customDate, setCustomDate] = useState("");
  const [logOpen, setLogOpen] = useState(false);
  const [editing, setEditing] = useState<EditingEntry | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const q = useTrackerDetail(workspace?.kind === "personal" ? ws : undefined, id, {
    baseline:
      baseline === "custom" && /^\d{4}-\d{2}-\d{2}$/.test(customDate)
        ? customDate
        : baseline === "custom"
          ? "first"
          : baseline,
    days: range,
  });
  const delEntry = useDeleteEntry(ws ?? "");
  const delTracker = useDeleteTracker(ws ?? "");
  const update = useUpdateTracker(ws ?? "");

  const series = q.data?.series ?? [];

  if (workspace && workspace.kind !== "personal") return <PersonalOnly what="Trackers" />;
  if (q.isPending || !ws) return <DetailSkeleton grid />;
  if (q.isError)
    return (
      <div className="mx-auto w-full max-w-5xl">
        <Empty
          icon={Minus}
          title={q.error.message}
          action={
            <Button size="sm" variant="outline" asChild>
              <Link href="/trackers">Back to trackers</Link>
            </Button>
          }
        />
      </div>
    );

  const { tracker: t, comparison: c, entries, stats } = q.data;
  const color = colorOf(t.color);
  const isMeasure = t.aggregation === "latest" && t.type !== "yes_no";
  const config = { value: { label: t.name, color } } satisfies ChartConfig;
  const points = series.filter((d) => d.value !== null).length;
  const hasData = points > 0;

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-5" style={{ "--c": color } as React.CSSProperties}>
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
              <span className="size-2.5 rounded-full bg-[var(--c)]" />
              {t.name}
            </h1>
            <p className="text-muted-foreground text-sm">
              {goalText(t)}
              {t.streak > 0 && ` · ${t.streak} ${t.schedule === "weekly" ? "week" : "day"} streak`}
            </p>
          </div>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => setLogOpen(true)}>
              {t.type === "rating" ? "Rate" : "Log"}
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="icon" variant="outline" className="size-8" aria-label="More actions">
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => setEditOpen(true)}>Edit tracker</DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() =>
                    update.mutate({ id: t.id, archived: !t.archivedAt }, { onSuccess: () => router.push("/trackers") })
                  }
                >
                  {t.archivedAt ? "Restore" : "Archive"}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onSelect={() => setConfirmDelete(true)}>
                  Delete tracker
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </div>

      {/* Then vs now */}
      <Card className="gap-0 p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4 pb-3">
          <h2 className="font-medium">Then vs now</h2>
          <div className="flex flex-wrap items-center gap-2">
            <ToggleGroup
              type="single"
              size="sm"
              variant="outline"
              value={baseline}
              onValueChange={(v) => v && setBaseline(v as typeof baseline)}
              aria-label="Compare from"
            >
              <ToggleGroupItem value="first">First entry</ToggleGroupItem>
              <ToggleGroupItem value="year">This year</ToggleGroupItem>
              <ToggleGroupItem value="custom">Pick a date</ToggleGroupItem>
            </ToggleGroup>
            {baseline === "custom" && (
              <DateField
                aria-label="Compare from date"
                value={customDate}
                onChange={setCustomDate}
                className="w-full sm:w-40"
              />
            )}
          </div>
        </div>
        <div className="px-5 pb-5">
          {c ? (
            <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_minmax(0,1.15fr)] md:gap-4">
              <Point label={`Then · ${shortDate(c.baseline.date)}`} t={t} v={c.baseline.value} />
              <ArrowRight className="size-4 text-muted-foreground" />
              <Point label={`Now · ${shortDate(c.current.date)}`} t={t} v={c.current.value} />
              <div
                className={cn(
                  "col-span-full grid gap-1 rounded-md px-3.5 py-3 md:col-span-1",
                  c.good === true
                    ? "bg-ok-bg text-ok"
                    : c.good === false
                      ? "bg-destructive/10 text-destructive-text"
                      : "bg-muted",
                )}
              >
                <b className="whitespace-nowrap font-semibold text-[22px] leading-tight tracking-tight">
                  {t.type === "duration"
                    ? `${c.change < 0 ? "\u2212" : "+"}${fmt(t, Math.abs(c.change))}`
                    : `${signed(c.change, t.type === "rating" ? 0 : 1)}${t.unit && t.type === "number" ? ` ${t.unit}` : ""}`}
                  {c.percent !== null && <span className="ml-2 font-normal text-sm">{signed(c.percent)}%</span>}
                </b>
                <span className="inline-flex items-center gap-1.5 font-medium text-xs">
                  {c.good === true ? (
                    <TrendingUp className="size-3.5" />
                  ) : c.good === false ? (
                    <TrendingDown className="size-3.5" />
                  ) : (
                    <Minus className="size-3.5" />
                  )}
                  {c.good === true
                    ? "Better, toward your goal"
                    : c.good === false
                      ? "Worse, away from your goal"
                      : "No change"}
                </span>
              </div>
            </div>
          ) : (
            <p className="text-muted-foreground text-sm">Log at least two different days to compare then and now.</p>
          )}
          {c && (
            <p className="mt-3 text-muted-foreground text-xs">
              {c.method === "latest"
                ? "Compares the first reading with the latest one."
                : "Compares your first 7 logged days with your last 7."}
            </p>
          )}
        </div>
      </Card>

      {/* Chart */}
      <Card className="gap-0 p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4 pb-2">
          <h2 className="font-medium">History</h2>
          <ToggleGroup
            type="single"
            size="sm"
            variant="outline"
            value={range}
            onValueChange={(v) => v && setRange(v as typeof range)}
            aria-label="Range"
          >
            <ToggleGroupItem value="30">30 days</ToggleGroupItem>
            <ToggleGroupItem value="90">90 days</ToggleGroupItem>
            <ToggleGroupItem value="365">Year</ToggleGroupItem>
          </ToggleGroup>
        </div>
        <div className="px-3 pb-4">
          {hasData ? (
            <ChartContainer config={config} className="aspect-auto h-64 w-full">
              {isMeasure ? (
                <LineChart data={series} margin={{ left: 4, right: 12, top: 8 }}>
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="date" tickFormatter={shortDate} tickLine={false} axisLine={false} minTickGap={32} />
                  <YAxis
                    width={40}
                    tickLine={false}
                    axisLine={false}
                    domain={
                      t.goalValue === null
                        ? ["auto", "auto"]
                        : [
                            (min: number) => Math.floor(Math.min(min, t.goalValue!) - 1),
                            (max: number) => Math.ceil(Math.max(max, t.goalValue!) + 1),
                          ]
                    }
                  />
                  {t.goalValue !== null && (
                    <ReferenceLine y={t.goalValue} strokeDasharray="4 4" stroke="var(--muted-foreground)" />
                  )}
                  <ChartTooltip
                    content={
                      <ChartTooltipContent
                        labelFormatter={(l) => longDate(String(l))}
                        formatter={(v) => fmt(t, Number(v))}
                      />
                    }
                  />
                  <Line
                    dataKey="value"
                    stroke="var(--color-value)"
                    strokeWidth={2}
                    dot={false}
                    connectNulls
                    type={t.type === "rating" ? "stepAfter" : "monotone"}
                  />
                </LineChart>
              ) : (
                <BarChart data={series} margin={{ left: 4, right: 12, top: 8 }}>
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="date" tickFormatter={shortDate} tickLine={false} axisLine={false} minTickGap={32} />
                  <YAxis width={40} tickLine={false} axisLine={false} />
                  {t.goalValue !== null && (
                    <ReferenceLine y={t.goalValue} strokeDasharray="4 4" stroke="var(--muted-foreground)" />
                  )}
                  <ChartTooltip
                    content={
                      <ChartTooltipContent
                        labelFormatter={(l) => longDate(String(l))}
                        formatter={(v) => fmt(t, Number(v))}
                      />
                    }
                  />
                  <Bar dataKey="value" fill="var(--color-value)" radius={2} />
                </BarChart>
              )}
            </ChartContainer>
          ) : (
            <p className="px-2 py-10 text-center text-muted-foreground text-sm">No entries in this range.</p>
          )}
          {t.goalValue !== null && hasData && (
            <p className="px-2 text-muted-foreground text-xs">Dashed line: {goalText(t).toLowerCase()}</p>
          )}
        </div>
      </Card>

      <div className="grid grid-cols-3 gap-3">
        <Stat label="Days logged" value={String(stats.daysLogged)} />
        <Stat label={isMeasure ? "Highest" : "Best day"} value={stats.best === null ? "—" : fmt(t, stats.best)} />
        <Stat label="Average" value={stats.average === null ? "—" : fmt(t, stats.average)} />
      </div>

      {/* Reminders */}
      <Card className="gap-0 p-0">
        <h2 className="px-5 pt-4 pb-1 font-medium">Reminders</h2>
        <div className="px-5 pb-5">
          <TrackerReminders
            ws={ws}
            trackerId={t.id}
            hasGoal={t.goalValue !== null && (t.type === "yes_no" || t.aggregation !== "latest")}
          />
        </div>
      </Card>

      {/* Entries */}
      <Card className="gap-0 p-0">
        <h2 className="px-5 pt-4 pb-2 font-medium">Entries</h2>
        {entries.length === 0 ? (
          <p className="px-5 pb-5 text-muted-foreground text-sm">No entries yet.</p>
        ) : (
          <ul>
            {entries.map((e) => (
              <li key={e.id} className="flex items-center gap-1 border-t py-1.5 pr-5 pl-3">
                {/* Tap the entry to fix it. */}
                <button
                  type="button"
                  onClick={() => setEditing(e)}
                  className="min-w-0 flex-1 rounded-md px-2 py-1 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  aria-label={`Edit entry: ${fmt(t, e.value)}, ${longDate(e.localDate)}`}
                >
                  <b className="block font-medium text-sm">{fmt(t, e.value)}</b>
                  <small className="block truncate text-muted-foreground text-xs">
                    {longDate(e.localDate)} · {time(e.occurredAt)}
                    {e.note ? ` · ${e.note}` : ""}
                  </small>
                </button>
                <Button size="icon" variant="ghost" aria-label="Edit entry" onClick={() => setEditing(e)}>
                  <Pencil className="size-4" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label="Delete entry"
                  disabled={delEntry.isPending}
                  onClick={() => delEntry.mutate({ ...e, trackerId: t.id })}
                >
                  <Trash2 className="size-4" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <LogDialog ws={ws} tracker={t} last={entries[0]?.value} open={logOpen} onOpenChange={setLogOpen} />
      <LogDialog ws={ws} tracker={t} editing={editing} open={!!editing} onOpenChange={(o) => !o && setEditing(null)} />
      <TrackerForm ws={ws} open={editOpen} onOpenChange={setEditOpen} editing={t as never} />
      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {t.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the tracker and all {stats.daysLogged} days of entries. Archive it instead if you might want
              the history later.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="danger"
              onClick={() => delTracker.mutate(t.id, { onSuccess: () => router.push("/trackers") })}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function Point({ label, t, v }: { label: string; t: Parameters<typeof formatValue>[0]; v: number }) {
  const f = formatValue(t, v);
  return (
    <div className="min-w-0">
      <small className="mb-0.5 block text-muted-foreground text-xs">{label}</small>
      <b className="block whitespace-nowrap font-semibold text-[21px] leading-tight tracking-tight md:text-[26px]">
        {f.main}
        {f.unit && <span className="ml-1 font-normal text-muted-foreground text-sm tracking-normal">{f.unit}</span>}
      </b>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Card className="gap-1 p-4">
      <span className="text-muted-foreground text-xs">{label}</span>
      <span className="truncate font-semibold text-lg tracking-tight">{value}</span>
    </Card>
  );
}
