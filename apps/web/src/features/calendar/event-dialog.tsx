"use client";
import { useState } from "react";
import { ResponsiveDialog } from "@/components/common/responsive-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { repeatOptions } from "@/features/tasks/dates";
import { longDate } from "@/lib/format";
import { type CalendarEvent, useCreateEvent, useDeleteEvent, useEvent, useUpdateEvent } from "./api";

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
    <ResponsiveDialog open={!!target} onOpenChange={(o) => !o && onClose()} title={title}>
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
    startDate: event?.startDate ?? date ?? "",
    endDate: event?.endDate ?? "",
    startTime: event?.startTime ?? "09:00",
    endTime: event?.endTime ?? "10:00",
    recurrence: event?.recurrence ?? "none",
    location: event?.location ?? "",
    notes: event?.notes ?? "",
  });
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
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
    };
    try {
      if (event) await update.mutateAsync({ id: event.id, ...json });
      else await create.mutateAsync(json);
      onDone();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const remove = async (only?: string) => {
    if (!event) return;
    await del.mutateAsync({ id: event.id, on: only });
    onDone();
  };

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
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="ev-allday">All day</Label>
          <Switch id="ev-allday" checked={f.allDay} onCheckedChange={(v) => set({ allDay: v })} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="ev-start">{f.allDay ? "Starts" : "Date"}</Label>
            <Input id="ev-start" type="date" value={f.startDate} onChange={(e) => set({ startDate: e.target.value })} />
          </div>
          {f.allDay ? (
            <div className="grid gap-1.5">
              <Label htmlFor="ev-end">Ends</Label>
              <Input
                id="ev-end"
                type="date"
                value={f.endDate || f.startDate}
                min={f.startDate}
                onChange={(e) => set({ endDate: e.target.value })}
              />
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <div className="grid gap-1.5">
                <Label htmlFor="ev-from">From</Label>
                <Input
                  id="ev-from"
                  type="time"
                  value={f.startTime}
                  onChange={(e) => set({ startTime: e.target.value })}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="ev-to">To</Label>
                <Input id="ev-to" type="time" value={f.endTime} onChange={(e) => set({ endTime: e.target.value })} />
              </div>
            </div>
          )}
        </div>
        <div className="grid gap-1.5">
          <Label>Repeat</Label>
          <Select value={f.recurrence} onValueChange={(v) => set({ recurrence: v })}>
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
