"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { DateField } from "@/components/common/date-field";
import { ResponsiveDialog } from "@/components/common/responsive-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useShowXp } from "@/lib/preferences";
import { useAddEntry, useUpdateEntry } from "./api";
import { fmt } from "./display";

const RATINGS = Array.from({ length: 10 }, (_, i) => String(i + 1));

type Tracker = {
  id: string;
  name: string;
  type: string;
  unit: string;
  goalValue: number | null;
  direction: string;
  aggregation: string;
};

/** An entry being fixed; the dialog opens filled in with it. */
export type EditingEntry = { id: string; value: number; localDate: string; note?: string | null };

/** One dialog for every tracker type: a number, a duration, or a 1-10 rating with a note. Also fixes an entry. */
export function LogDialog({
  ws,
  tracker,
  last,
  open,
  onOpenChange,
  editing,
  prefill,
  showView,
}: {
  ws: string;
  tracker: Tracker | null;
  last?: number | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  editing?: EditingEntry | null;
  /** From Quick log: a value in the tracker's unit (null leaves it empty) and a day other than today. */
  prefill?: { value: number | null; date?: string } | null;
  /** Quick log: the saved message gets a View button that opens this tracker's history. */
  showView?: boolean;
}) {
  const showXp = useShowXp();
  const router = useRouter();
  const add = useAddEntry(
    ws,
    showView && tracker ? { label: "View", onClick: () => router.push(`/trackers/${tracker.id}`) } : undefined,
  );
  const update = useUpdateEntry(ws);
  const pending = add.isPending || update.isPending;
  const [value, setValue] = useState("");
  const [hours, setHours] = useState("");
  const [mins, setMins] = useState("");
  const [rating, setRating] = useState<string>("");
  const [note, setNote] = useState("");
  const [date, setDate] = useState("");

  useEffect(() => {
    if (!open) return;
    if (editing) {
      const v = editing.value;
      setValue(String(v));
      setHours(String(Math.floor(v / 60) || ""));
      setMins(String(Math.round(v % 60) || ""));
      setRating(String(Math.round(v)));
      setNote(editing.note ?? "");
      setDate(editing.localDate);
      return;
    }
    const v = prefill?.value ?? null;
    setValue(v != null ? String(v) : "");
    setHours(v != null ? String(Math.floor(v / 60) || "") : "");
    setMins(v != null ? String(Math.round(v % 60) || "") : "");
    setRating(v != null ? String(Math.round(v)) : last ? String(Math.round(last)) : "");
    setNote("");
    setDate(prefill?.date ?? "");
  }, [open, last, editing, prefill]);

  if (!tracker) return null;
  const t = tracker;
  const parsed =
    t.type === "duration"
      ? (Number(hours) || 0) * 60 + (Number(mins) || 0)
      : t.type === "rating"
        ? Number(rating)
        : Number(value.replace(/,/g, ""));
  const valid = Number.isFinite(parsed) && parsed > 0;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    if (editing) {
      update.mutate(
        {
          id: editing.id,
          value: parsed,
          note: note.trim() || null,
          // Only a new day moves it; the time it was logged stays otherwise.
          ...(date && date !== editing.localDate ? { occurredAt: new Date(`${date}T12:00:00`).toISOString() } : {}),
        },
        { onSuccess: () => onOpenChange(false) },
      );
      return;
    }
    // A past date is logged at noon that day so it lands on the right local day.
    const occurredAt = date ? new Date(`${date}T12:00:00`).toISOString() : undefined;
    add.mutate(
      { id: t.id, name: t.name, value: parsed, note: note || undefined, occurredAt },
      { onSuccess: () => onOpenChange(false) },
    );
  };

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={editing ? `Edit ${t.name} entry` : t.type === "rating" ? `Rate ${t.name}` : `Log ${t.name}`}
      description={editing ? `Was ${fmt(t, editing.value)}` : last != null ? `Last: ${fmt(t, last)}` : undefined}
    >
      <form id="log-entry" onSubmit={submit} className="grid gap-4 pb-2">
        {t.type === "duration" && (
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="log-h">Hours</Label>
              <Input
                id="log-h"
                inputMode="numeric"
                value={hours}
                onChange={(e) => setHours(e.target.value)}
                placeholder="0"
                autoFocus
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="log-m">Minutes</Label>
              <Input
                id="log-m"
                inputMode="numeric"
                value={mins}
                onChange={(e) => setMins(e.target.value)}
                placeholder="0"
              />
            </div>
          </div>
        )}
        {t.type === "rating" && (
          <div className="grid gap-1.5">
            <Label id="log-r">Rating</Label>
            <ToggleGroup
              type="single"
              aria-labelledby="log-r"
              value={rating}
              onValueChange={setRating}
              variant="outline"
              className="grid w-full grid-cols-5 sm:grid-cols-10"
            >
              {RATINGS.map((r) => (
                <ToggleGroupItem key={r} value={r} className="tabular-nums">
                  {r}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            <div className="flex justify-between text-muted-foreground text-xs">
              <span>Just starting</span>
              <span>Expert</span>
            </div>
          </div>
        )}
        {(t.type === "number" || t.type === "yes_no") && (
          <div className="grid gap-1.5">
            <Label htmlFor="log-v">Amount{t.unit ? ` (${t.unit})` : ""}</Label>
            <Input
              id="log-v"
              placeholder="0"
              inputMode="decimal"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              autoFocus
            />
          </div>
        )}
        <div className="grid gap-1.5">
          <Label htmlFor="log-n">{t.type === "rating" ? "What changed?" : "Note (optional)"}</Label>
          <Textarea
            id="log-n"
            placeholder={t.type === "rating" ? "Slept late, skipped breakfast" : "Anything worth remembering"}
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={500}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="log-d">Date</Label>
          <DateField
            id="log-d"
            value={date}
            onChange={setDate}
            placeholder="Today"
            clearable={!editing}
            className="w-full sm:w-44"
          />
          {!editing && (
            <p className="text-muted-foreground text-xs">
              Leave empty for now.{showXp && " Past days are saved but earn no XP."}
            </p>
          )}
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" disabled={!valid || pending}>
            {pending ? "Saving…" : editing ? "Save changes" : "Save"}
          </Button>
        </div>
      </form>
    </ResponsiveDialog>
  );
}
