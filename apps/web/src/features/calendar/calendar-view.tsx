"use client";
import { DragDropProvider, useDraggable, useDroppable } from "@dnd-kit/react";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ResponsiveDialog } from "@/components/common/responsive-dialog";
import { CalendarBody, CalendarSkeleton } from "@/components/common/skeletons";
import { StatusPanel } from "@/components/common/status-art";
import { useWorkspace } from "@/components/shell/workspace-context";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useUpdateTask } from "@/features/tasks/api";
import { time12 } from "@/features/tasks/dates";
import { useIsMobile } from "@/hooks/use-mobile";
import { addDaysLocal, longDate } from "@/lib/format";
import { useToday } from "@/lib/use-today";
import { cn } from "@/lib/utils";
import { type CalendarItem, useCalendar, useUpdateEvent } from "./api";
import { type CalView, dayHeading, days, minutes, rangeOf, step, titleOf, VIEWS, WEEKDAYS } from "./dates";
import { EventDialog, type EventTarget } from "./event-dialog";
import { byDay, ItemDialog, ItemRow, Marker, tagVar, timeText } from "./parts";

const isDate = (s: string | null): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);

export function CalendarView() {
  const { workspace } = useWorkspace();
  const ws = workspace?.id;
  const canWrite = workspace?.role !== "viewer";
  const today = useToday();
  const mobile = useIsMobile();
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  // A phone opens on Agenda, a wider screen on Month, unless the link says otherwise.
  const viewOf = (p: URLSearchParams): CalView => {
    const raw = p.get("view");
    return raw === "month" || raw === "week" || raw === "agenda" ? raw : mobile ? "agenda" : "month";
  };
  const dateOf = (p: URLSearchParams) => (isDate(p.get("date")) ? p.get("date")! : (today ?? ""));
  const view = viewOf(params);
  const date = dateOf(params);
  const [selected, setSelected] = useState<string | null>(null);
  const [dayOpen, setDayOpen] = useState<string | null>(null);
  const [eventTarget, setEventTarget] = useState<EventTarget>(null);
  const [item, setItem] = useState<CalendarItem | null>(null);
  const qc = useQueryClient();
  const updateTask = useUpdateTask(ws ?? "");

  // The address updates a moment after router.replace, so a quick second tap (Month, then Next) would build on the
  // old address and undo the first. Each tap builds on the last one asked for until the address catches up.
  // Kept for a second at most, so Back or a link that changes the address later is never overridden.
  const pending = useRef<{ p: URLSearchParams; at: number } | null>(null);
  const current = () =>
    new URLSearchParams(pending.current && Date.now() - pending.current.at < 1000 ? pending.current.p : params);
  useEffect(() => {
    if (pending.current?.p.toString() === params.toString()) pending.current = null;
  }, [params]);
  const go = (patch: { view?: CalView; date?: string }) => {
    const next = current();
    if (patch.view) next.set("view", patch.view);
    if (patch.date) next.set("date", patch.date);
    pending.current = { p: next, at: Date.now() };
    router.replace(`${pathname}?${next}`, { scroll: false });
  };
  const stepBy = (by: 1 | -1) => {
    const c = current();
    go({ date: step(viewOf(c), dateOf(c), by) });
  };

  const range = date ? rangeOf(view, date) : { from: "", to: "" };
  const q = useCalendar(ws && date ? ws : undefined, range.from, range.to);
  const all = q.data?.items ?? [];
  // What to show: each kind can be hidden (remembered on this device), and events narrowed to one tag.
  const [hidden, setHidden] = useHiddenKinds();
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const tags = [
    ...new Set(
      all
        .filter((i) => i.kind === "event")
        .map((i) => i.tag)
        .filter((t): t is string => !!t),
    ),
  ].sort();
  const items = all.filter(
    (i) => !hidden.has(filterKind(i.kind)) && (!tagFilter || i.kind !== "event" || i.tag === tagFilter),
  );

  const open = (i: CalendarItem) => {
    setDayOpen(null);
    if (i.kind === "event") setEventTarget({ mode: "edit", id: i.id, on: i.date });
    else setItem(i);
  };
  const updateEvent = useUpdateEvent(ws ?? "");
  /** Dragged to another day: a one-off event moves; a repeating one moves only that day. */
  const moveEvent = (i: CalendarItem, fromDay: string, toDay: string) => {
    const gap = Math.round((Date.parse(toDay) - Date.parse(fromDay)) / 86_400_000);
    const start = addDaysLocal(i.date, gap);
    updateEvent.mutate(
      i.repeatText
        ? { id: i.id, on: i.date, startDate: start }
        : { id: i.id, startDate: start, endDate: i.endDate ? addDaysLocal(i.endDate, gap) : null },
    );
  };
  const markDone = async (i: CalendarItem) => {
    await updateTask.mutateAsync({ id: i.id, status: i.done ? "todo" : "done" });
    await qc.invalidateQueries({ queryKey: ["calendar", ws] });
    setItem(null);
  };
  const newEvent = (d?: string) => {
    setDayOpen(null);
    setEventTarget({ mode: "new", date: d ?? selected ?? (date === today || !today ? date : date) });
  };

  if (!ws || !today || !date) return <CalendarSkeleton />;

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-semibold text-2xl tracking-tight">Calendar</h1>
          <p className="text-muted-foreground text-sm">{titleOf(view, date)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            value={view}
            onValueChange={(v) => v && go({ view: v as CalView })}
            aria-label="Calendar view"
          >
            {VIEWS.map((v) => (
              <ToggleGroupItem key={v.value} value={v.value} className="px-3">
                {v.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          {canWrite && (
            <Button size="sm" onClick={() => newEvent()}>
              <Plus /> New event
            </Button>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1 gap-y-2">
        <Button variant="outline" size="icon" className="size-8" aria-label="Previous" onClick={() => stepBy(-1)}>
          <ChevronLeft />
        </Button>
        <Button variant="outline" size="icon" className="size-8" aria-label="Next" onClick={() => stepBy(1)}>
          <ChevronRight />
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="h-8"
          onClick={() => {
            setSelected(today);
            go({ date: today });
          }}
        >
          Today
        </Button>
        <Filters
          hidden={hidden}
          onToggle={(k) => {
            const next = new Set(hidden);
            if (next.has(k)) next.delete(k);
            else next.add(k);
            setHidden(next);
          }}
          tags={[...new Set([...tags, ...(tagFilter ? [tagFilter] : [])])]}
          tag={tagFilter}
          onTag={setTagFilter}
        />
      </div>

      {q.data?.truncated && (
        <p role="status" className="text-muted-foreground text-sm">
          There's too much to show at once here, so some items are left out. Try a shorter view, like Week.
        </p>
      )}
      {q.isPending ? (
        <CalendarBody />
      ) : q.isError ? (
        <StatusPanel
          kind="error"
          title="The calendar didn't load"
          action={<Button onClick={() => q.refetch()}>Try again</Button>}
        >
          {q.error.message}
        </StatusPanel>
      ) : view === "month" ? (
        <MonthView
          date={date}
          today={today}
          items={items}
          mobile={mobile}
          selected={selected}
          onSelect={setSelected}
          onMore={setDayOpen}
          onOpen={open}
          onAdd={canWrite ? newEvent : undefined}
          onMove={canWrite && !mobile ? moveEvent : undefined}
        />
      ) : view === "week" ? (
        <WeekView
          date={date}
          today={today}
          items={items}
          mobile={mobile}
          selected={selected}
          onSelect={setSelected}
          onOpen={open}
        />
      ) : (
        <AgendaView
          from={range.from}
          today={today}
          items={items}
          onOpen={open}
          onAdd={canWrite ? () => newEvent(today) : undefined}
        />
      )}

      <DayDialog
        day={dayOpen}
        today={today}
        items={dayOpen ? (byDay(items, [dayOpen]).get(dayOpen) ?? []) : []}
        onOpen={open}
        onAdd={canWrite ? newEvent : undefined}
        onClose={() => setDayOpen(null)}
      />
      <EventDialog ws={ws} target={eventTarget} canWrite={canWrite} onClose={() => setEventTarget(null)} />
      <ItemDialog item={item} onClose={() => setItem(null)} onMarkDone={markDone} busy={updateTask.isPending} />
    </div>
  );
}

type FilterKind = "event" | "task" | "bill" | "holiday";
const FILTERS: { kind: FilterKind; label: string }[] = [
  { kind: "event", label: "Events" },
  { kind: "task", label: "Tasks" },
  { kind: "bill", label: "Bills" },
  { kind: "holiday", label: "Holidays" },
];
/** Loan payments sit with bills. */
const filterKind = (k: CalendarItem["kind"]): FilterKind => (k === "loan" ? "bill" : k);
const HIDE_KEY = "gawi.calendar.hidden";

function useHiddenKinds() {
  const [hidden, set] = useState<Set<FilterKind>>(() => new Set());
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(HIDE_KEY) ?? "[]") as string[];
      set(new Set(saved.filter((k): k is FilterKind => FILTERS.some((f) => f.kind === k))));
    } catch {}
  }, []);
  const save = (next: Set<FilterKind>) => {
    set(next);
    try {
      localStorage.setItem(HIDE_KEY, JSON.stringify([...next]));
    } catch {}
  };
  return [hidden, save] as const;
}

/**
 * One row that is both the legend and the filter: each kind shows its marker and turns on or off, and events
 * can be narrowed to one tag. Off reads as off without colour: the button is unpressed and its label struck through.
 */
function Filters({
  hidden,
  onToggle,
  tags,
  tag,
  onTag,
}: {
  hidden: Set<FilterKind>;
  onToggle: (k: FilterKind) => void;
  tags: string[];
  tag: string | null;
  onTag: (t: string | null) => void;
}) {
  return (
    <fieldset className="-mx-1 flex w-full min-w-0 items-center gap-1 overflow-x-auto px-1 [scrollbar-width:none] sm:ml-auto sm:w-auto">
      <legend className="sr-only">Show on calendar</legend>
      {FILTERS.map((f) => {
        const on = !hidden.has(f.kind);
        return (
          <button
            key={f.kind}
            type="button"
            aria-pressed={on}
            onClick={() => onToggle(f.kind)}
            className={cn(
              "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs transition-[background-color,color,transform] active:scale-[0.97]",
              on
                ? "border-border bg-background text-foreground hover:bg-muted"
                : "border-dashed text-muted-foreground hover:bg-muted/60",
            )}
          >
            <span className={cn("transition-opacity", !on && "opacity-40")}>
              <Marker kind={f.kind} tag={f.kind === "holiday" ? "Holiday" : null} className="text-muted-foreground" />
            </span>
            <span className={cn(!on && "line-through decoration-muted-foreground/60")}>{f.label}</span>
          </button>
        );
      })}
      {tags.length > 0 && !hidden.has("event") && (
        <Select value={tag ?? ALL_TAGS} onValueChange={(v) => onTag(v === ALL_TAGS ? null : v)}>
          <SelectTrigger size="sm" className="h-8 w-auto shrink-0 gap-1.5 text-xs" aria-label="Event tag">
            <SelectValue />
          </SelectTrigger>
          <SelectContent align="end">
            <SelectItem value={ALL_TAGS}>All tags</SelectItem>
            {tags.map((t) => (
              <SelectItem key={t} value={t}>
                <span className="size-2 rounded-full" style={{ background: tagVar(t) }} />
                {t}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </fieldset>
  );
}
const ALL_TAGS = "__all";

/* ---------- Month ---------- */

const MAX_IN_CELL = 3;

function MonthView({
  date,
  today,
  items,
  mobile,
  selected,
  onSelect,
  onMore,
  onOpen,
  onAdd,
  onMove,
}: {
  date: string;
  today: string;
  items: CalendarItem[];
  mobile: boolean;
  selected: string | null;
  onSelect: (d: string) => void;
  onMore: (d: string) => void;
  onOpen: (i: CalendarItem) => void;
  onAdd?: (d: string) => void;
  /** Dropped on another day (events only, desktop month view). */
  onMove?: (i: CalendarItem, from: string, to: string) => void;
}) {
  const { from } = rangeOf("month", date);
  const grid = days(from, 42);
  const map = useMemo(() => byDay(items, grid), [items, grid]);
  const month = date.slice(0, 7);
  const sel = selected && map.has(selected) ? selected : map.has(today) ? today : `${month}-01`;
  // Drop a last row that is all next month.
  const rows = grid.slice(35, 42).every((d) => d.slice(0, 7) !== month) ? 5 : 6;

  return (
    <div className="grid gap-4">
      <Card className="gap-0 overflow-hidden p-0">
        <div className="grid grid-cols-7 border-b text-center text-muted-foreground text-xs">
          {WEEKDAYS.map((d) => (
            <div key={d} className="py-2">
              {/* Two letters on phones: one letter can't tell Saturday from Sunday. */}
              {mobile ? d.slice(0, 2) : d}
            </div>
          ))}
        </div>
        <DragDropProvider
          onDragEnd={(e) => {
            const from = e.operation.source?.data as { item: CalendarItem; day: string } | undefined;
            const to = e.operation.target?.id;
            if (!e.canceled && from && typeof to === "string" && to !== from.day) onMove?.(from.item, from.day, to);
          }}
        >
          <div className="grid grid-cols-7">
            {grid.slice(0, rows * 7).map((d, idx) => {
              const list = map.get(d) ?? [];
              const out = d.slice(0, 7) !== month;
              const isToday = d === today;
              const num = (
                <span
                  className={cn(
                    "grid size-6 place-items-center rounded-full text-xs tabular-nums",
                    isToday && "bg-foreground font-semibold text-background",
                    out && !isToday && "text-muted-foreground",
                  )}
                >
                  {Number(d.slice(8))}
                </span>
              );
              const border = cn(idx % 7 !== 6 && "border-r", idx < (rows - 1) * 7 && "border-b");
              if (mobile)
                return (
                  <button
                    key={d}
                    type="button"
                    aria-label={`${longDate(d)}, ${list.length} item${list.length === 1 ? "" : "s"}`}
                    aria-pressed={sel === d}
                    onClick={() => onSelect(d)}
                    className={cn(
                      "grid h-14 justify-items-center content-start gap-1 pt-1",
                      border,
                      sel === d && "bg-muted",
                    )}
                  >
                    {num}
                    <span className="flex gap-0.5 text-muted-foreground">
                      {[...new Set(list.map((i) => (i.kind === "loan" ? "bill" : i.kind)))].map((k) => (
                        <Marker key={k} kind={k} className="size-2" />
                      ))}
                    </span>
                  </button>
                );
              const shown = list.slice(0, list.length > MAX_IN_CELL ? MAX_IN_CELL - 1 : MAX_IN_CELL);
              return (
                <DayCell
                  key={d}
                  day={d}
                  className={cn("group grid min-h-28 content-start gap-0.5 p-1", border, out && "bg-muted/30")}
                >
                  <div className="flex items-center justify-between">
                    {num}
                    {onAdd && (
                      <button
                        type="button"
                        aria-label={`Add event on ${longDate(d)}`}
                        onClick={() => onAdd(d)}
                        className="grid size-6 place-items-center rounded text-muted-foreground opacity-0 hover:bg-muted focus-visible:opacity-100 group-hover:opacity-100"
                      >
                        <Plus className="size-3.5" />
                      </button>
                    )}
                  </div>
                  {shown.map((i) => (
                    <MonthChip
                      key={i.key}
                      item={i}
                      day={d}
                      canDrag={!!onMove && i.kind === "event"}
                      onOpen={() => onOpen(i)}
                    />
                  ))}
                  {list.length > shown.length && (
                    <button
                      type="button"
                      onClick={() => onMore(d)}
                      className="min-h-6 rounded px-1 text-left text-muted-foreground text-xs hover:bg-muted"
                    >
                      +{list.length - shown.length} more
                    </button>
                  )}
                </DayCell>
              );
            })}
          </div>
        </DragDropProvider>
      </Card>
      {mobile && <DayList day={sel} today={today} items={map.get(sel) ?? []} onOpen={onOpen} onAdd={onAdd} />}
    </div>
  );
}

/** A day in the month grid that events can be dropped on. */
function DayCell({ day, className, children }: { day: string; className: string; children: React.ReactNode }) {
  const { ref, isDropTarget } = useDroppable({ id: day });
  return (
    <div ref={ref} className={cn(className, isDropTarget && "bg-muted ring-2 ring-ring/40 ring-inset")}>
      {children}
    </div>
  );
}

/** One item in a month cell. Events can be dragged to another day; a click still opens them. */
function MonthChip({
  item: i,
  day,
  canDrag,
  onOpen,
}: {
  item: CalendarItem;
  day: string;
  canDrag: boolean;
  onOpen: () => void;
}) {
  const { ref, isDragSource } = useDraggable({ id: `${i.key}@${day}`, data: { item: i, day }, disabled: !canDrag });
  return (
    <button
      // Only draggable items get the drag ref: dnd-kit marks the rest aria-disabled, which reads as unclickable.
      ref={canDrag ? ref : undefined}
      type="button"
      onClick={onOpen}
      title={`${i.title} · ${timeText(i)}${canDrag ? " · drag to move" : ""}`}
      className={cn(
        "flex min-h-6 min-w-0 items-center gap-1.5 rounded px-1 text-left text-xs hover:bg-muted",
        i.projected && "text-muted-foreground",
        canDrag && "cursor-grab active:cursor-grabbing",
        isDragSource && "z-10 bg-background shadow-md ring-1 ring-border",
      )}
    >
      <Marker kind={i.kind} tag={i.tag} className="size-2 text-muted-foreground" />
      {!i.allDay && i.startTime && (
        <span className="shrink-0 text-muted-foreground tabular-nums">{time12(i.startTime)?.replace(":00", "")}</span>
      )}
      <span className={cn("truncate", i.done && "text-muted-foreground line-through")}>{i.title}</span>
    </button>
  );
}

function DayList({
  day,
  today,
  items,
  onOpen,
  onAdd,
}: {
  day: string;
  today: string;
  items: CalendarItem[];
  onOpen: (i: CalendarItem) => void;
  onAdd?: (d: string) => void;
}) {
  return (
    <Card className="gap-1 p-3">
      <div className="flex items-center justify-between px-2">
        <h2 className="font-medium text-sm">{dayHeading(day, today)}</h2>
        {onAdd && (
          <Button variant="ghost" size="sm" onClick={() => onAdd(day)}>
            <Plus /> Add
          </Button>
        )}
      </div>
      {items.length ? (
        items.map((i) => <ItemRow key={i.key} item={i} onOpen={() => onOpen(i)} />)
      ) : (
        <p className="px-2 py-3 text-muted-foreground text-sm">Nothing on this day.</p>
      )}
    </Card>
  );
}

function DayDialog({
  day,
  today,
  items,
  onOpen,
  onAdd,
  onClose,
}: {
  day: string | null;
  today: string;
  items: CalendarItem[];
  onOpen: (i: CalendarItem) => void;
  onAdd?: (d: string) => void;
  onClose: () => void;
}) {
  return (
    <ResponsiveDialog
      open={!!day}
      onOpenChange={(o) => !o && onClose()}
      title={day ? dayHeading(day, today) : ""}
      footer={
        onAdd &&
        day && (
          <Button onClick={() => onAdd(day)}>
            <Plus /> Add event
          </Button>
        )
      }
    >
      <div className="grid pb-2">
        {items.map((i) => (
          <ItemRow key={i.key} item={i} onOpen={() => onOpen(i)} />
        ))}
      </div>
    </ResponsiveDialog>
  );
}

/* ---------- Week ---------- */

const HOUR = 44;
/** 1:00 to 23:00, the hour lines of the day grid. */
const HOURS = Array.from({ length: 23 }, (_, h) => h + 1);

type Placed = { item: CalendarItem; top: number; height: number; col: number; cols: number };

/** Places timed items in columns so overlapping ones sit side by side. */
function place(list: CalendarItem[]): Placed[] {
  const timed = list
    .filter((i) => !i.allDay && i.startTime)
    .map((i) => {
      const s = minutes(i.startTime!);
      const e = i.endTime ? Math.max(minutes(i.endTime), s + 15) : s + (i.kind === "event" ? 60 : 30);
      return { item: i, s, e };
    })
    .sort((a, b) => a.s - b.s || b.e - a.e);
  const out: Placed[] = [];
  let cluster: { item: CalendarItem; s: number; e: number; col: number }[] = [];
  let clusterEnd = -1;
  const flush = () => {
    const cols = Math.max(1, ...cluster.map((c) => c.col + 1));
    for (const c of cluster)
      out.push({
        item: c.item,
        top: (c.s / 60) * HOUR,
        height: Math.max(((c.e - c.s) / 60) * HOUR, 20),
        col: c.col,
        cols,
      });
    cluster = [];
  };
  for (const t of timed) {
    if (t.s >= clusterEnd && cluster.length) flush();
    const ends: number[] = [];
    for (const c of cluster) ends[c.col] = Math.max(ends[c.col] ?? 0, c.e);
    let col = 0;
    while (ends[col] !== undefined && ends[col]! > t.s) col++;
    cluster.push({ ...t, col });
    clusterEnd = Math.max(clusterEnd, t.e);
  }
  if (cluster.length) flush();
  return out;
}

function WeekView({
  date,
  today,
  items,
  mobile,
  selected,
  onSelect,
  onOpen,
}: {
  date: string;
  today: string;
  items: CalendarItem[];
  mobile: boolean;
  selected: string | null;
  onSelect: (d: string) => void;
  onOpen: (i: CalendarItem) => void;
}) {
  const week = days(rangeOf("week", date).from, 7);
  const map = useMemo(() => byDay(items, week), [items, week]);
  const sel = selected && week.includes(selected) ? selected : week.includes(today) ? today : week[0]!;
  const shown = mobile ? [sel] : week;
  const scroller = useRef<HTMLDivElement>(null);
  const earliest = Math.min(
    ...shown.flatMap((d) =>
      (map.get(d) ?? []).filter((i) => !i.allDay && i.startTime).map((i) => minutes(i.startTime!)),
    ),
    7 * 60,
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll once per week or day shown
  useEffect(() => {
    scroller.current?.scrollTo({ top: Math.max(0, (earliest / 60 - 0.5) * HOUR) });
  }, [date, sel]);
  const cols = mobile ? "grid-cols-[3rem_1fr]" : "grid-cols-[3rem_repeat(7,minmax(0,1fr))]";

  return (
    <div className="grid gap-3">
      {mobile && (
        <div className="grid grid-cols-7 gap-1" role="tablist" aria-label="Day">
          {week.map((d, i) => (
            <button
              key={d}
              type="button"
              role="tab"
              aria-selected={sel === d}
              onClick={() => onSelect(d)}
              className={cn(
                "grid justify-items-center gap-0.5 rounded-md py-1.5 text-xs",
                sel === d ? "bg-foreground text-background" : "hover:bg-muted",
              )}
            >
              <span>{WEEKDAYS[i]![0]}</span>
              <span
                className={cn(
                  "font-medium tabular-nums",
                  d === today && sel !== d && "text-foreground underline decoration-2 underline-offset-4",
                )}
              >
                {Number(d.slice(8))}
              </span>
            </button>
          ))}
        </div>
      )}
      <Card className="gap-0 overflow-hidden p-0">
        <div className={cn("grid border-b", cols)}>
          <div className="border-r" />
          {shown.map((d, i) => (
            <div key={d} className={cn("grid justify-items-center py-2 text-xs", i < shown.length - 1 && "border-r")}>
              <span className="text-muted-foreground">{WEEKDAYS[(week.indexOf(d) + 7) % 7]}</span>
              <span
                className={cn(
                  "grid size-6 place-items-center rounded-full font-medium tabular-nums",
                  d === today && "bg-foreground text-background",
                )}
              >
                {Number(d.slice(8))}
              </span>
            </div>
          ))}
        </div>
        <div className={cn("grid border-b", cols)}>
          <div className="border-r px-1 py-1.5 text-right text-[10px] text-muted-foreground">All day</div>
          {shown.map((d, i) => {
            const allDay = (map.get(d) ?? []).filter((x) => x.allDay || !x.startTime);
            return (
              <div key={d} className={cn("grid content-start gap-0.5 p-1", i < shown.length - 1 && "border-r")}>
                {allDay.map((x) => (
                  <button
                    key={x.key}
                    type="button"
                    onClick={() => onOpen(x)}
                    className={cn(
                      "flex min-w-0 items-center gap-1.5 rounded bg-muted/60 px-1.5 py-0.5 text-left text-xs hover:bg-muted",
                      x.projected && "text-muted-foreground",
                    )}
                  >
                    <Marker kind={x.kind} tag={x.tag} className="size-2 text-muted-foreground" />
                    <span className={cn("truncate", x.done && "line-through")}>{x.title}</span>
                  </button>
                ))}
              </div>
            );
          })}
        </div>
        <div ref={scroller} className="max-h-[60svh] overflow-y-auto">
          <div className={cn("relative grid", cols)} style={{ height: HOUR * 24 }}>
            <div className="relative border-r">
              {HOURS.map((h) => (
                <span
                  key={h}
                  className="absolute right-1 -translate-y-1/2 text-[10px] text-muted-foreground tabular-nums"
                  style={{ top: h * HOUR }}
                >
                  {time12(`${String(h).padStart(2, "0")}:00`)?.replace(":00", "")}
                </span>
              ))}
            </div>
            {shown.map((d, i) => (
              <div key={d} className={cn("relative", i < shown.length - 1 && "border-r")}>
                {HOURS.map((h) => (
                  <div key={h} className="absolute inset-x-0 border-t border-dashed" style={{ top: h * HOUR }} />
                ))}
                {place(map.get(d) ?? []).map((p) => (
                  <button
                    key={p.item.key}
                    type="button"
                    onClick={() => onOpen(p.item)}
                    className={cn(
                      "absolute overflow-hidden rounded-md border bg-background px-1.5 py-0.5 text-left text-xs shadow-xs hover:bg-muted",
                      p.item.projected && "text-muted-foreground",
                    )}
                    style={{
                      top: p.top,
                      height: p.height,
                      left: `calc(${(p.col / p.cols) * 100}% + 2px)`,
                      width: `calc(${100 / p.cols}% - 4px)`,
                    }}
                  >
                    <span className="flex items-center gap-1">
                      <Marker kind={p.item.kind} tag={p.item.tag} className="size-2 text-muted-foreground" />
                      <span className={cn("truncate font-medium", p.item.done && "line-through")}>{p.item.title}</span>
                    </span>
                    {p.height > 30 && <span className="block truncate text-muted-foreground">{timeText(p.item)}</span>}
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>
      </Card>
    </div>
  );
}

/* ---------- Agenda ---------- */

function AgendaView({
  from,
  today,
  items,
  onOpen,
  onAdd,
}: {
  from: string;
  today: string;
  items: CalendarItem[];
  onOpen: (i: CalendarItem) => void;
  onAdd?: () => void;
}) {
  // Each item once, on its first day in range (a trip that began earlier shows on the first day here).
  const groups = new Map<string, CalendarItem[]>();
  for (const i of items) {
    const d = i.date < from ? from : i.date;
    groups.set(d, [...(groups.get(d) ?? []), i]);
  }
  if (!groups.size)
    return (
      <StatusPanel
        kind="empty"
        title="Nothing in the next 60 days"
        action={
          onAdd && (
            <Button onClick={onAdd}>
              <Plus /> New event
            </Button>
          )
        }
      >
        Events you add, tasks with due dates, bills and loan payments all show up here.
      </StatusPanel>
    );
  return (
    <Card className="gap-0 p-0">
      {[...groups.entries()].map(([d, list], gi) => (
        <section key={d} className={cn("grid gap-0.5 p-3", gi > 0 && "border-t")} aria-label={dayHeading(d, today)}>
          <h2
            className={cn(
              "px-2 pb-1 font-medium text-sm",
              d === today && "text-foreground underline decoration-2 underline-offset-4",
            )}
          >
            {dayHeading(d, today)}
          </h2>
          {list.map((i) => (
            <ItemRow key={i.key} item={i} onOpen={() => onOpen(i)} />
          ))}
        </section>
      ))}
    </Card>
  );
}
