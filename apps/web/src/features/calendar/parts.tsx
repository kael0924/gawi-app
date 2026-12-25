"use client";
import Link from "next/link";
import { ResponsiveDialog } from "@/components/common/responsive-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { pesos } from "@/features/money/display";
import { time12 } from "@/features/tasks/dates";
import { addDaysLocal, longDate, shortDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { CalendarItem } from "./api";

export const KIND_LABEL = { event: "Event", task: "Task due", bill: "Bill due", loan: "Loan payment" } as const;

/**
 * Each kind has its own shape so it reads without colour: circle = event, outlined square = task,
 * diamond = bill or loan payment.
 */
export function Marker({ kind, className }: { kind: CalendarItem["kind"]; className?: string }) {
  return (
    <svg viewBox="0 0 10 10" aria-hidden className={cn("size-2.5 shrink-0", className)}>
      {kind === "event" && <circle cx="5" cy="5" r="4.2" fill="var(--d-water)" />}
      {kind === "task" && (
        <rect x="1.2" y="1.2" width="7.6" height="7.6" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
      )}
      {(kind === "bill" || kind === "loan") && <path d="M5 .6 9.4 5 5 9.4 .6 5Z" fill="var(--warn)" />}
    </svg>
  );
}

export function timeText(i: Pick<CalendarItem, "allDay" | "startTime" | "endTime">) {
  if (i.allDay || !i.startTime) return "All day";
  return i.endTime ? `${time12(i.startTime)} – ${time12(i.endTime)}` : time12(i.startTime)!;
}

/** One line under the title: where, how much, how often. */
export function itemMeta(i: CalendarItem) {
  return [
    i.endDate ? `Until ${shortDate(i.endDate)}` : null,
    i.location,
    i.amount != null ? pesos(i.amount) : null,
    i.repeatText,
    i.projected && i.kind !== "event" ? "Upcoming repeat" : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Spreads multi-day events over every day they cover, within the given days. */
export function byDay(items: CalendarItem[], dayList: string[]) {
  const map = new Map<string, CalendarItem[]>(dayList.map((d) => [d, []]));
  for (const i of items) {
    if (!i.endDate) {
      map.get(i.date)?.push(i);
      continue;
    }
    for (let d = i.date; d <= i.endDate; d = addDaysLocal(d, 1)) map.get(d)?.push(i);
  }
  return map;
}

export function ItemRow({
  item,
  onOpen,
  showTime = true,
}: {
  item: CalendarItem;
  onOpen: () => void;
  showTime?: boolean;
}) {
  const meta = itemMeta(item);
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        "flex w-full items-start gap-3 rounded-md px-2 py-2 text-left hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring",
        item.projected && "text-muted-foreground",
      )}
    >
      <Marker kind={item.kind} className="mt-1.5 text-muted-foreground" />
      {showTime && (
        <span className="w-24 shrink-0 pt-0.5 text-muted-foreground text-xs tabular-nums">{timeText(item)}</span>
      )}
      <span className="grid min-w-0 flex-1">
        <span className={cn("truncate font-medium text-sm", item.done && "text-muted-foreground line-through")}>
          {item.title}
        </span>
        {meta && <span className="truncate text-muted-foreground text-xs">{meta}</span>}
      </span>
      {item.overdue && (
        <Badge variant="outline" className="shrink-0 border-[var(--warn)] text-[var(--warn)]">
          Overdue
        </Badge>
      )}
    </button>
  );
}

/** Details for a task, bill or loan payment, with a way to act on it where it lives. */
export function ItemDialog({
  item,
  onClose,
  onMarkDone,
  busy,
}: {
  item: CalendarItem | null;
  onClose: () => void;
  onMarkDone: (i: CalendarItem) => void;
  busy: boolean;
}) {
  const i = item;
  const href = !i ? "#" : i.kind === "task" ? "/tasks" : i.kind === "bill" ? "/money/bills" : `/money/loans/${i.id}`;
  return (
    <ResponsiveDialog
      open={!!i}
      onOpenChange={(o) => !o && onClose()}
      title={i?.title ?? ""}
      description={i ? `${KIND_LABEL[i.kind]} · ${longDate(i.date)} · ${timeText(i)}` : undefined}
      footer={
        i && (
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" asChild>
              <Link href={href}>
                {i.kind === "task" ? "Open Tasks" : i.kind === "bill" ? "Open Bills" : "Open loan"}
              </Link>
            </Button>
            {i.kind === "task" && !i.projected && (
              <Button onClick={() => onMarkDone(i)} disabled={busy}>
                {i.done ? "Mark not done" : "Mark done"}
              </Button>
            )}
          </div>
        )
      }
    >
      {i && (
        <div className="grid gap-2 pb-2 text-sm">
          {itemMeta(i) && <p className="text-muted-foreground">{itemMeta(i)}</p>}
          {i.notes && <p className="whitespace-pre-wrap">{i.notes}</p>}
          {i.projected && (
            <p className="text-muted-foreground">
              {i.kind === "task"
                ? "This repeat appears once the one before it is done."
                : "This is a future repeat. Pay or skip the current one first."}
            </p>
          )}
          {i.done && <p className="text-muted-foreground">Done.</p>}
        </div>
      )}
    </ResponsiveDialog>
  );
}
