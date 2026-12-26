"use client";
import { TASK_OFFSETS } from "@gawi/validation";
import { Bell, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { type Reminder, useAddReminder, useReminders, useRemoveReminder } from "./api";

export const time12 = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number) as [number, number];
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

/** "30 minutes before", "On the day at 9:00 AM"… Date-only tasks count from 9:00 AM on the day. */
export function offsetLabel(minutes: number, dueTime: string | null) {
  if (minutes === 0) return dueTime ? "At the due time" : "On the day, 9:00 AM";
  if (minutes < 60) return `${minutes} minutes before`;
  if (minutes < 1440) return minutes === 60 ? "1 hour before" : `${minutes / 60} hours before`;
  if (minutes === 10080) return dueTime ? "1 week before" : "1 week before, 9:00 AM";
  const days = minutes / 1440;
  const base = days === 1 ? "1 day before" : `${days} days before`;
  return dueTime ? base : `${base}, 9:00 AM`;
}

function Chip({ text, onRemove }: { text: string; onRemove: () => void }) {
  return (
    <li className="flex items-center gap-2 rounded-md border py-1 pr-1 pl-2.5 text-sm">
      <Bell className="size-3.5 text-muted-foreground" />
      <span className="flex-1">{text}</span>
      <Button size="icon" variant="ghost" className="size-7" aria-label={`Remove reminder: ${text}`} onClick={onRemove}>
        <X className="size-3.5" />
      </Button>
    </li>
  );
}

export function TaskReminders({
  ws,
  taskId,
  dueDate,
  dueTime,
  done,
  shared,
}: {
  ws: string;
  taskId: string;
  dueDate: string | null;
  dueTime: string | null;
  done: boolean;
  shared: boolean;
}) {
  const list = useReminders(ws, "task", taskId);
  const add = useAddReminder(ws);
  const remove = useRemoveReminder(ws);
  const used = new Set((list.data ?? []).map((r) => r.offsetMinutes));
  // Sub-day offsets only make sense when there's a time.
  const choices = TASK_OFFSETS.filter((m) => !used.has(m) && (dueTime || m === 0 || m >= 1440));
  return (
    <div className="grid gap-1.5">
      <Label>Reminders</Label>
      {(list.data?.length ?? 0) > 0 && (
        <ul className="grid gap-1">
          {list.data!.map((r: Reminder) => (
            <Chip key={r.id} text={offsetLabel(r.offsetMinutes ?? 0, dueTime)} onRemove={() => remove.mutate(r.id)} />
          ))}
        </ul>
      )}
      {!dueDate ? (
        <p className="text-muted-foreground text-sm">Set a due date to add a reminder.</p>
      ) : done ? (
        <p className="text-muted-foreground text-sm">Finished tasks don't send reminders.</p>
      ) : (
        choices.length > 0 && (
          <Select
            value=""
            onValueChange={(v) => add.mutate({ kind: "task", targetId: taskId, offsetMinutes: Number(v) })}
          >
            <SelectTrigger className="w-full" aria-label="Add reminder">
              <SelectValue placeholder="Add reminder" />
            </SelectTrigger>
            <SelectContent>
              {choices.map((m) => (
                <SelectItem key={m} value={String(m)}>
                  {offsetLabel(m, dueTime)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )
      )}
      <p className="text-muted-foreground text-xs">
        {shared ? "Only you get these. " : ""}They show in the bell, and as notifications if{" "}
        <Link href="/settings/notifications" className="underline underline-offset-2">
          push is on
        </Link>
        .
      </p>
    </div>
  );
}

const DAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export function daysText(days: number[]) {
  if (!days.length || days.length === 7) return "every day";
  if (days.join() === "1,2,3,4,5") return "on weekdays";
  if (days.join() === "0,6") return "on weekends";
  return `on ${days.map((d) => DAY_NAMES[d]).join(", ")}`;
}

export function TrackerReminders({ ws, trackerId, hasGoal }: { ws: string; trackerId: string; hasGoal: boolean }) {
  const list = useReminders(ws, "tracker", trackerId);
  const add = useAddReminder(ws);
  const remove = useRemoveReminder(ws);
  const [time, setTime] = useState("15:00");
  const [days, setDays] = useState<string[]>([]);
  const [skip, setSkip] = useState(true);
  const doneWord = hasGoal ? "hit your goal" : "logged";
  return (
    <div className="grid gap-3">
      {(list.data?.length ?? 0) > 0 ? (
        <ul className="grid gap-1">
          {list.data!.map((r) => (
            <Chip
              key={r.id}
              text={`${time12(r.time ?? "09:00")} ${daysText(r.days)}${r.onlyIfNotDone ? `, unless already ${doneWord}` : ""}`}
              onRemove={() => remove.mutate(r.id)}
            />
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground text-sm">No reminders. Add one to get a nudge at a time that suits you.</p>
      )}
      <form
        className="grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!/^\d{2}:\d{2}$/.test(time)) return;
          add.mutate(
            { kind: "tracker", targetId: trackerId, time, days: days.map(Number), onlyIfNotDone: skip },
            { onSuccess: () => setDays([]) },
          );
        }}
      >
        <div className="flex flex-wrap items-end gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="rem-time">Time</Label>
            <Input
              id="rem-time"
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              className="w-32"
              required
            />
          </div>
          <div className="grid gap-1.5">
            <span className="font-medium text-sm" id="rem-days">
              Days <span className="font-normal text-muted-foreground">(none picked = every day)</span>
            </span>
            <ToggleGroup
              type="multiple"
              variant="outline"
              size="sm"
              value={days}
              onValueChange={setDays}
              aria-labelledby="rem-days"
            >
              {DAYS.map((d, i) => (
                <ToggleGroupItem key={DAY_NAMES[i]} value={String(i)} aria-label={DAY_NAMES[i]} className="w-9">
                  {d}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Label className="font-normal">
            <Checkbox checked={skip} onCheckedChange={(c) => setSkip(c === true)} />
            Skip days I've already {doneWord}
          </Label>
          <Button type="submit" size="sm" variant="outline" disabled={add.isPending}>
            <Bell /> Add reminder
          </Button>
        </div>
      </form>
    </div>
  );
}
