"use client";
import { GOAL_MAX_STEPS, GOAL_MIN_STEPS, GOAL_SIZE_LABEL, type GoalSize, suggestSize } from "@gawi/validation";
import { Plus, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { DateField } from "@/components/common/date-field";
import { ResponsiveDialog } from "@/components/common/responsive-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useShowXp } from "@/lib/preferences";
import { cn } from "@/lib/utils";
import { type GoalDetail, useCreateGoal, useLinkOptions, useUpdateGoal } from "./api";
import { draftToInput, KindToggle, LinkFields, newDraft, SIZES, type StepDraft } from "./parts";

const monthsBetween = (a: string, b: string) => {
  const [ay, am] = a.split("-").map(Number) as [number, number];
  const [by, bm] = b.split("-").map(Number) as [number, number];
  return Math.max(0, (by - ay) * 12 + (bm - am));
};

/** New goal (with steps), or edit an existing goal's title, why, due date and size. */
export function GoalDialog({
  ws,
  today,
  open,
  onOpenChange,
  goal,
  onCreated,
}: {
  ws: string;
  today: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  goal?: GoalDetail;
  onCreated?: (id: string) => void;
}) {
  const showXp = useShowXp();
  const [title, setTitle] = useState("");
  const [why, setWhy] = useState("");
  const [due, setDue] = useState("");
  const [steps, setSteps] = useState<StepDraft[]>([]);
  const [size, setSize] = useState<GoalSize | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const create = useCreateGoal(ws);
  const update = useUpdateGoal(ws);
  const anyLinked = steps.some((s) => s.linked);
  const opts = useLinkOptions(ws, open && anyLinked);

  useEffect(() => {
    if (!open) return;
    setErr(null);
    setTitle(goal?.title ?? "");
    setWhy(goal?.why ?? "");
    setDue(goal?.dueDate ?? `${today.slice(0, 4)}-12-31`);
    setSteps(goal ? [] : [newDraft(), newDraft("Finish")]);
    setSize(goal?.size ?? null);
  }, [open, goal, today]);

  const count = goal ? goal.total : steps.length;
  const months = monthsBetween(goal?.startDate ?? today, due || today);
  const suggested = suggestSize(count, months);
  const chosen = size && count >= GOAL_MIN_STEPS[size] ? size : suggested;
  const busy = create.isPending || update.isPending;

  const save = () => {
    setErr(null);
    if (!title.trim()) return setErr("Give the goal a title");
    if (!due) return setErr("Pick a due date");
    if (goal) {
      return update.mutate(
        { id: goal.id, title: title.trim(), why: why.trim() || null, dueDate: due, size: chosen },
        { onSuccess: () => onOpenChange(false) },
      );
    }
    const inputs = steps.map(draftToInput);
    const bad = inputs.find((i) => typeof i === "string");
    if (bad) return setErr(bad as string);
    create.mutate(
      {
        title: title.trim(),
        why: why.trim() || null,
        dueDate: due,
        size: chosen,
        steps: inputs as Exclude<(typeof inputs)[number], string>[],
      },
      {
        onSuccess: ({ r }) => {
          onOpenChange(false);
          if (r.goal) onCreated?.(r.goal.id);
        },
      },
    );
  };

  const focusKey = useRef<string | null>(null);
  // Typed something that closing would lose (asks before a swipe, Esc or outside tap throws it away).
  const dirty = goal
    ? title !== goal.title || why !== (goal.why ?? "")
    : !!(title.trim() || why.trim() || steps.some((x) => x.title.trim()));
  const setStep = (i: number, d: StepDraft) => setSteps((s) => s.map((x, j) => (j === i ? d : x)));

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      dirty={dirty}
      discardLabel={goal ? "Discard your edits?" : "Discard this goal?"}
      title={goal ? "Edit goal" : "New goal"}
      description={goal ? "Steps are edited on the goal itself." : "Gawi never adds goals for you. This one is yours."}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={save} disabled={busy}>
            {goal ? "Save goal" : "Create goal"}
          </Button>
        </div>
      }
    >
      <form
        className="grid gap-5 pb-1"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div className="grid gap-2">
          <Label htmlFor="goal-title">Title</Label>
          <Input
            id="goal-title"
            placeholder="e.g. Reach 85 kg"
            value={title}
            maxLength={120}
            onChange={(e) => setTitle(e.target.value)}
            autoFocus
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="goal-why">
            Why <span className="font-normal text-muted-foreground">(optional)</span>
          </Label>
          <Textarea
            id="goal-why"
            placeholder="What will this change for you?"
            value={why}
            maxLength={1000}
            onChange={(e) => setWhy(e.target.value)}
            rows={3}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="goal-due">Due date</Label>
          <DateField
            id="goal-due"
            value={due}
            min={goal?.startDate ?? today}
            onChange={setDue}
            className="w-full sm:w-48"
          />
        </div>

        {!goal && (
          <fieldset className="grid gap-2">
            <legend className="mb-2 font-medium text-sm">Steps</legend>
            {steps.map((s, i) => (
              <div key={s.key} className="grid gap-2 rounded-md border p-2 sm:border-0 sm:p-0">
                {/* Phones: step name and remove on one line, kind below. Wider screens: all on one line. */}
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 sm:flex">
                  <Input
                    aria-label={`Step ${i + 1}`}
                    ref={(el) => {
                      // The step just added gets the cursor and scrolls into view.
                      if (el && focusKey.current === s.key) {
                        focusKey.current = null;
                        el.focus();
                        el.scrollIntoView({ block: "nearest" });
                      }
                    }}
                    placeholder={i === 0 ? "Reach the halfway point" : "Next step"}
                    value={s.title}
                    maxLength={120}
                    onChange={(e) => setStep(i, { ...s, title: e.target.value })}
                    onKeyDown={(e) => {
                      // Enter in the last step starts the next one, so a list can be typed without the mouse.
                      if (e.key !== "Enter" || i !== steps.length - 1 || !s.title.trim()) return;
                      if (steps.length >= GOAL_MAX_STEPS) return;
                      e.preventDefault();
                      const d = newDraft();
                      focusKey.current = d.key;
                      setSteps((x) => [...x, d]);
                    }}
                    className="min-w-0 flex-1 basis-48"
                  />
                  <div className="col-span-2 row-start-2">
                    <KindToggle draft={s} onChange={(d) => setStep(i, d)} label={`Step ${i + 1} kind`} />
                  </div>
                  <Button
                    className="col-start-2 row-start-1"
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove step ${i + 1}`}
                    disabled={steps.length === 1}
                    onClick={() => setSteps((x) => x.filter((_, j) => j !== i))}
                  >
                    <X />
                  </Button>
                </div>
                {s.linked && (
                  <LinkFields draft={s} onChange={(d) => setStep(i, d)} opts={opts.data} idPrefix={`s${i}`} />
                )}
              </div>
            ))}
            <div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={steps.length >= GOAL_MAX_STEPS}
                onClick={() => {
                  const d = newDraft();
                  focusKey.current = d.key;
                  setSteps((x) => [...x, d]);
                }}
              >
                <Plus /> Add step
              </Button>
            </div>
            {steps.length >= GOAL_MAX_STEPS && (
              <p className="text-muted-foreground text-xs" role="status">
                {GOAL_MAX_STEPS} steps is the most a goal can have. Split a bigger goal into two.
              </p>
            )}
            <p className="text-muted-foreground text-xs">
              {showXp ? "Each step gives +20 XP. " : ""}A linked step ticks itself when its number is reached.
            </p>
          </fieldset>
        )}

        <fieldset className="grid gap-2">
          <legend className="mb-2 font-medium text-sm">Size</legend>
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Size">
            {SIZES.map((o) => {
              const short = count < GOAL_MIN_STEPS[o.size];
              return (
                // biome-ignore lint/a11y/useSemanticElements: card-style radio, keyboard handled by the button
                <button
                  key={o.size}
                  type="button"
                  role="radio"
                  aria-checked={chosen === o.size}
                  disabled={short}
                  onClick={() => setSize(o.size)}
                  className={cn(
                    "grid gap-0.5 rounded-md border px-3 py-2.5 text-left",
                    chosen === o.size
                      ? "border-foreground ring-1 ring-foreground"
                      : short
                        ? "cursor-not-allowed opacity-60"
                        : "hover:bg-muted",
                  )}
                >
                  <span className="font-medium text-sm">{o.label}</span>
                  {showXp && <span className="text-muted-foreground text-xs">+{o.xp} XP</span>}
                  {short && (
                    <span className="text-muted-foreground text-xs">needs {GOAL_MIN_STEPS[o.size]}+ steps</span>
                  )}
                </button>
              );
            })}
          </div>
          <p className="text-muted-foreground text-xs">
            Suggested: {GOAL_SIZE_LABEL[suggested]}, {count} {count === 1 ? "step" : "steps"} over{" "}
            {months === 0 ? "under a month" : `${months} ${months === 1 ? "month" : "months"}`}. Bigger sizes need more
            steps. The bonus is paid when the last step is ticked and the goal is at least a week old.
          </p>
        </fieldset>
        {err && (
          <p className="text-destructive text-sm" role="alert">
            {err}
          </p>
        )}
        <button type="submit" hidden />
      </form>
    </ResponsiveDialog>
  );
}
