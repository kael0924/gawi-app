"use client";
import type { EventInput, EventUpdate } from "@gawi/validation";
import { useState } from "react";
import { DateField, TimeField } from "@/components/common/date-field";
import { ResponsiveDialog } from "@/components/common/responsive-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  isTwiceMonthlyDay,
  nextTwiceMonthly,
  rebaseRepeat,
  repeatOptions,
  repeatPreview,
  TWICE_MONTHLY,
} from "@/features/tasks/dates";
import { addDaysLocal, longDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { type CalendarEvent, useCreateEvent, useDeleteEvent, useEvent, useUpdateEvent } from "./api";
import { TagPicker } from "./parts";

export type EventTarget = { mode: "new"; date: string } | { mode: "edit"; id: string; on: string } | null;

export function EventDialog({
  ws,
  target,
  canWrite,
  onClose,
}: {
  ws: string;
  target: EventTarget;
  canWrite: boolean;
  onClose: () => void;
}) {
  const editId = target?.mode === "edit" ? target.id : null;
  const q = useEvent(ws, editId);
  const title = target?.mode === "new" ? "New event" : canWrite ? "Edit event" : "Event";
  return (
    <ResponsiveDialog open={!!target} onOpenChange={(o) => !o && onClose()} title={title} guard={canWrite}>
      {target?.mode === "new" && (
        <EventForm key={`new-${target.date}`} ws={ws} date={target.date} canWrite onDone={onClose} />
      )}
      {target?.mode === "edit" &&
        (q.data ? (
          <EventForm key={q.data.id} ws={ws} event={q.data} on={target.on} canWrite={canWrite} onDone={onClose} />
        ) : q.isError ? (
          <p className="pb-4 text-muted-foreground text-sm">This event was deleted.</p>
        ) : (
          <Skeleton className="mb-4 h-72 w-full" />
        ))}
    </ResponsiveDialog>
  );
}

function EventForm({
  ws,
  event,
  date,
  on,
  canWrite,
  onDone,
}: {
  ws: string;
  event?: CalendarEvent;
  date?: string;
  on?: string;
  canWrite: boolean;
  onDone: () => void;
}) {
  const create = useCreateEvent(ws);
  const update = useUpdateEvent(ws);
  const del = useDeleteEvent(ws);
  const [f, setF] = useState({
    title: event?.title ?? "",
    allDay: event?.allDay ?? true,
    // A repeating event opens on the day that was tapped; saving works out what that means for the series.
    startDate: (event?.recurrence && on) || event?.startDate || date || "",
    endDate: event?.endDate
      ? addDaysLocal(event.endDate, event.recurrence && on ? dayGap(event.startDate, on) : 0)
      : "",
    startTime: event?.startTime ?? "09:00",
    endTime: event?.endTime ?? "10:00",
    recurrence: event?.recurrence ?? "none",
    location: event?.location ?? "",
    notes: event?.notes ?? "",
    tag: event?.tag ?? "",
  });
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  /** A save waiting for "only this day" or "every day" (repeating events only). */
  const [pending, setPending] = useState<Draft | null>(null);
  const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }));
  const repeats = repeatOptions(f.startDate || null);
  const knownRepeat = repeats.some((r) => r.value === f.recurrence);
  const busy = create.isPending || update.isPending || del.isPending;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!f.title.trim()) return setError("Give it a title");
    if (!f.startDate) return setError("Pick a date");
    if (f.allDay && f.endDate && f.endDate < f.startDate) return setError("End on or after the start");
    if (!f.allDay && f.endTime && f.endTime <= f.startTime) return setError("End after it starts");
    setError(null);
    const json = {
      title: f.title.trim(),
      allDay: f.allDay,
      startDate: f.startDate,
      endDate: f.allDay && f.endDate && f.endDate !== f.startDate ? f.endDate : null,
      startTime: f.allDay ? null : f.startTime,
      endTime: f.allDay ? null : f.endTime || null,
      recurrence: f.recurrence === "none" ? null : f.recurrence,
      location: f.location.trim() || null,
      notes: f.notes.trim() || null,
      tag: f.tag.trim() || null,
    };
    if (event?.recurrence && on && json.recurrence === event.recurrence) return setPending(json);
    await save(json);
  };

  /** `only`: change just the tapped day. Otherwise the whole series, moved by as many days as the date moved. */
  const save = async (json: Draft, only?: boolean) => {
    try {
      if (event && only) await update.mutateAsync({ id: event.id, on, ...json, recurrence: null });
      else if (event) {
        const shift = event.recurrence && on ? dayGap(on, json.startDate) : 0;
        await update.mutateAsync({
          id: event.id,
          ...json,
          ...(shift || (event.recurrence && on)
            ? {
                startDate: addDaysLocal(event.startDate, shift),
                endDate: json.endDate
                  ? addDaysLocal(json.endDate, dayGap(json.startDate, event.startDate) + shift)
                  : null,
              }
            : {}),
        });
      } else await create.mutateAsync(json as EventInput);
      onDone();
    } catch (err) {
      setPending(null);
      setError((err as Error).message);
    }
  };

  const remove = async (only?: string) => {
    if (!event) return;
    await del.mutateAsync({ id: event.id, on: only });
    onDone();
  };

  if (pending && event && on)
    return (
      <div className="grid gap-4 pb-4">
        <p className="text-sm">
          “{event.title}” repeats. Save these changes for {longDate(on)} only, or for every day it repeats?
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={() => setPending(null)} disabled={busy}>
            Back
          </Button>
          <Button variant="outline" onClick={() => save(pending, true)} disabled={busy}>
            Only this day
          </Button>
          <Button onClick={() => save(pending)} disabled={busy}>
            Every day
          </Button>
        </div>
      </div>
    );

  if (confirming && event)
    return (
      <div className="grid gap-4 pb-4">
        <p className="text-sm">
          {event.recurrence
            ? `“${event.title}” repeats. Remove only ${longDate(on ?? event.startDate)}, or every day it repeats?`
            : `Delete “${event.title}”? This can't be undone.`}
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={() => setConfirming(false)} disabled={busy}>
            Cancel
          </Button>
          {event.recurrence && (
            <Button variant="outline" onClick={() => remove(on ?? event.startDate)} disabled={busy}>
              Only this day
            </Button>
          )}
          <Button variant="destructive" onClick={() => remove()} disabled={busy}>
            {event.recurrence ? "Every day" : "Delete"}
          </Button>
        </div>
      </div>
    );

  return (
    <form onSubmit={submit} className="grid gap-4 pb-4">
      <fieldset disabled={!canWrite || busy} className="grid gap-4">
        <div className="grid gap-1.5">
          <Label htmlFor="ev-title">Title</Label>
          <Input
            id="ev-title"
            placeholder="Dentist appointment"
            value={f.title}
            onChange={(e) => set({ title: e.target.value })}
            maxLength={200}
            autoFocus
          />
        </div>
        <TagPicker value={f.tag} onChange={(tag) => set({ tag })} />
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="ev-allday">All day</Label>
          <Switch id="ev-allday" checked={f.allDay} onCheckedChange={(v) => set({ allDay: v })} />
        </div>
        {/* Two dates fit side by side on a phone; a date plus two times don't, so the times get their own row. */}
        <div className={cn("grid gap-3", f.allDay ? "grid-cols-2" : "sm:grid-cols-2")}>
          <div className="grid gap-1.5">
            <Label htmlFor="ev-start">{f.allDay ? "Starts" : "Date"}</Label>
            <DateField
              id="ev-start"
              value={f.startDate}
              onChange={(v) =>
                v &&
                set({
                  startDate: f.recurrence === TWICE_MONTHLY ? nextTwiceMonthly(v) : v,
                  recurrence: rebaseRepeat(f.recurrence, f.startDate || null, v),
                })
              }
            />
          </div>
          {f.allDay ? (
            <div className="grid gap-1.5">
              <Label htmlFor="ev-end">Ends</Label>
              <DateField
                id="ev-end"
                value={f.endDate || f.startDate}
                min={f.startDate}
                onChange={(v) => v && set({ endDate: v })}
              />
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <div className="grid gap-1.5">
                <Label htmlFor="ev-from">From</Label>
                <TimeField id="ev-from" value={f.startTime} onChange={(v) => v && set({ startTime: v })} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="ev-to">To</Label>
                <TimeField id="ev-to" value={f.endTime} onChange={(v) => v && set({ endTime: v })} />
              </div>
            </div>
          )}
        </div>
        <div className="grid gap-1.5">
          <Label>Repeat</Label>
          <Select
            value={f.recurrence}
            onValueChange={(v) =>
              // Twice a month starts on the next 15th or last day, so the first one isn't a stray date.
              set(
                v === TWICE_MONTHLY && f.startDate && !isTwiceMonthlyDay(f.startDate)
                  ? { recurrence: v, startDate: nextTwiceMonthly(f.startDate), endDate: "" }
                  : { recurrence: v },
              )
            }
          >
            <SelectTrigger className="w-full" aria-label="Repeat">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {!knownRepeat && <SelectItem value={f.recurrence}>{event?.repeatText ?? "Custom"}</SelectItem>}
              {repeats.map((r) => (
                <SelectItem key={r.value} value={r.value}>
                  {r.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {repeatPreview(f.recurrence, f.startDate || null).length > 0 && (
            <p className="text-muted-foreground text-xs">
              Next: {repeatPreview(f.recurrence, f.startDate || null).join(", ")}, and so on
            </p>
          )}
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="ev-loc">Location</Label>
          <Input
            id="ev-loc"
            placeholder="Makati Med, 4th floor"
            value={f.location}
            onChange={(e) => set({ location: e.target.value })}
            maxLength={200}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="ev-notes">Notes</Label>
          <Textarea
            id="ev-notes"
            placeholder="Bring the referral letter"
            value={f.notes}
            onChange={(e) => set({ notes: e.target.value })}
            maxLength={5000}
            rows={3}
          />
        </div>
      </fieldset>
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      {canWrite && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {event ? (
            <Button
              type="button"
              variant="ghost"
              className="text-destructive"
              onClick={() => setConfirming(true)}
              disabled={busy}
            >
              Delete
            </Button>
          ) : (
            <span />
          )}
          <Button type="submit" disabled={busy}>
            {event ? "Save" : "Add event"}
          </Button>
        </div>
      )}
    </form>
  );
}

type Draft = EventUpdate & { title: string; startDate: string };

/** Whole days from a to b. */
function dayGap(a: string, b: string) {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
}
