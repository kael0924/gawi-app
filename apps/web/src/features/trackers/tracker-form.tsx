"use client";
import { PRESETS, type TrackerInput } from "@gawi/validation";
import { useEffect, useState } from "react";
import { ResponsiveDialog } from "@/components/common/responsive-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useCreateTracker, useUpdateTracker } from "./api";

const PRESET_BUTTONS = [
  ["water", "Water"],
  ["weight", "Weight"],
  ["sleep", "Sleep"],
  ["exercise", "Exercise"],
  ["habit", "Habit"],
  ["skill", "Skill rating"],
  ["custom", "Custom"],
] as const;
const CUSTOM: TrackerInput = {
  name: "",
  type: "number",
  unit: "",
  aggregation: "sum",
  goalValue: null,
  direction: "increase",
  schedule: "daily",
  days: [],
  quickAdd: [],
  icon: "target",
  color: "task",
  category: "custom",
  presetKey: null,
};
const DAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const toGoalText = (t: Pick<TrackerInput, "type" | "goalValue">) =>
  t.goalValue === null ? "" : String(t.type === "duration" ? t.goalValue / 60 : t.goalValue);

type Editing = { id: string } & Pick<
  TrackerInput,
  "name" | "type" | "unit" | "aggregation" | "goalValue" | "direction" | "schedule" | "days" | "quickAdd"
>;

export function TrackerForm({
  ws,
  open,
  onOpenChange,
  editing,
}: {
  ws: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  editing?: Editing | null;
}) {
  const create = useCreateTracker(ws);
  const update = useUpdateTracker(ws);
  const [preset, setPreset] = useState<string>("water");
  const [m, setM] = useState<TrackerInput>(PRESETS.water);
  const [goal, setGoal] = useState("");
  const [quick, setQuick] = useState("");

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setM({ ...CUSTOM, ...editing });
      setGoal(toGoalText(editing));
      setQuick(editing.quickAdd.join(", "));
    } else {
      setPreset("water");
      setM(PRESETS.water);
      setGoal(toGoalText(PRESETS.water));
      setQuick(PRESETS.water.quickAdd.join(", "));
    }
  }, [open, editing]);

  const pick = (key: string) => {
    if (!key) return;
    setPreset(key);
    const next = key === "custom" ? CUSTOM : PRESETS[key as keyof typeof PRESETS];
    setM({ ...next, name: next.name || "" });
    setGoal(toGoalText(next));
    setQuick(next.quickAdd.join(", "));
  };

  const set = <K extends keyof TrackerInput>(k: K, v: TrackerInput[K]) => setM((p) => ({ ...p, [k]: v }));
  const goalNum = goal.trim() === "" ? null : Number(goal);
  const goalValue =
    goalNum === null || !Number.isFinite(goalNum) || goalNum <= 0
      ? null
      : m.type === "duration"
        ? Math.round(goalNum * 60)
        : goalNum;
  const quickAdd = quick
    .split(",")
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isFinite(n) && n > 0)
    .slice(0, 4);
  const valid =
    m.name.trim().length > 0 &&
    (m.schedule !== "days" || m.days.length > 0) &&
    (m.type !== "rating" || goalValue === null || goalValue <= 10);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    const body = { ...m, name: m.name.trim(), goalValue, quickAdd };
    const done = { onSuccess: () => onOpenChange(false) };
    if (editing) {
      const { name, unit, direction, schedule, days } = body;
      update.mutate({ id: editing.id, name, unit, goalValue, direction, schedule, days, quickAdd }, done);
    } else create.mutate(body, done);
  };
  const pending = create.isPending || update.isPending;
  const goalLabel =
    m.type === "duration"
      ? "Goal (hours)"
      : m.type === "rating"
        ? "Target (1–10)"
        : m.type === "yes_no"
          ? ""
          : `Goal${m.unit ? ` (${m.unit})` : ""}`;

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      guard
      title={editing ? `Edit ${editing.name}` : "New tracker"}
      description={editing ? undefined : "Start from a preset or make your own."}
    >
      <form onSubmit={submit} className="grid gap-4 pb-2">
        {!editing && (
          <div className="grid gap-1.5">
            <Label id="tf-pre">Start from</Label>
            <ToggleGroup
              type="single"
              aria-labelledby="tf-pre"
              value={preset}
              onValueChange={pick}
              variant="outline"
              className="grid w-full grid-cols-2 sm:grid-cols-4"
            >
              {PRESET_BUTTONS.map(([k, label]) => (
                <ToggleGroupItem key={k} value={k}>
                  {label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
        )}
        <div className="grid gap-1.5">
          <Label htmlFor="tf-name">Name</Label>
          <Input
            id="tf-name"
            value={m.name}
            onChange={(e) => set("name", e.target.value)}
            placeholder={m.type === "rating" ? "e.g. Coding" : m.type === "yes_no" ? "e.g. No soda" : "e.g. Pages read"}
            maxLength={60}
            autoFocus={!editing}
          />
        </div>
        {!editing && preset === "custom" && (
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label>Type</Label>
              <Select
                value={m.type}
                onValueChange={(v) =>
                  setM((p) => ({
                    ...p,
                    type: v as TrackerInput["type"],
                    aggregation: v === "yes_no" || v === "rating" ? "latest" : p.aggregation,
                    unit: v === "duration" ? "min" : v === "rating" ? "/10" : v === "yes_no" ? "" : p.unit,
                  }))
                }
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="number">Number</SelectItem>
                  <SelectItem value="duration">Duration</SelectItem>
                  <SelectItem value="yes_no">Yes / No</SelectItem>
                  <SelectItem value="rating">Rating 1–10</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {m.type === "number" && (
              <div className="grid gap-1.5">
                <Label>Each day counts</Label>
                <Select
                  value={m.aggregation}
                  onValueChange={(v) => set("aggregation", v as TrackerInput["aggregation"])}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="sum">The total</SelectItem>
                    <SelectItem value="avg">The average</SelectItem>
                    <SelectItem value="latest">The latest entry</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
        )}
        {m.type !== "yes_no" && (
          <div className="grid grid-cols-2 gap-3">
            {m.type === "number" && (
              <div className="grid gap-1.5">
                <Label htmlFor="tf-unit">Unit</Label>
                <Input
                  id="tf-unit"
                  value={m.unit}
                  onChange={(e) => set("unit", e.target.value)}
                  placeholder="e.g. pages"
                  maxLength={20}
                />
              </div>
            )}
            <div className="grid gap-1.5">
              <Label htmlFor="tf-goal">{goalLabel}</Label>
              <Input
                id="tf-goal"
                inputMode="decimal"
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                placeholder="Optional"
              />
            </div>
            {m.type !== "rating" && (
              <div className="grid gap-1.5">
                <Label>Better when it goes</Label>
                <Select value={m.direction} onValueChange={(v) => set("direction", v as TrackerInput["direction"])}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="increase">Up</SelectItem>
                    <SelectItem value="decrease">Down</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
        )}
        {m.type === "number" && m.aggregation === "sum" && (
          <div className="grid gap-1.5">
            <Label htmlFor="tf-quick">Quick add buttons</Label>
            <Input id="tf-quick" value={quick} onChange={(e) => setQuick(e.target.value)} placeholder="e.g. 250, 500" />
          </div>
        )}
        <div className="grid gap-1.5">
          <Label>Schedule</Label>
          <Select value={m.schedule} onValueChange={(v) => set("schedule", v as TrackerInput["schedule"])}>
            <SelectTrigger className="w-full sm:w-56">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="daily">Every day</SelectItem>
              <SelectItem value="days">Specific days</SelectItem>
              <SelectItem value="weekly">Once a week</SelectItem>
            </SelectContent>
          </Select>
          {m.schedule === "days" && (
            <ToggleGroup
              type="multiple"
              aria-label="Days"
              value={m.days.map(String)}
              onValueChange={(v) => set("days", v.map(Number).sort())}
              variant="outline"
              className="mt-1 grid w-full grid-cols-7"
            >
              {DAYS.map((d, i) => (
                <ToggleGroupItem key={DAY_NAMES[i]} value={String(i)} aria-label={DAY_NAMES[i]}>
                  {d}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          )}
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" disabled={!valid || pending}>
            {pending ? "Saving…" : editing ? "Save" : "Add tracker"}
          </Button>
        </div>
      </form>
    </ResponsiveDialog>
  );
}
