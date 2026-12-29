"use client";
import { move as moveItems } from "@dnd-kit/helpers";
import { DragDropProvider } from "@dnd-kit/react";
import { useSortable } from "@dnd-kit/react/sortable";
import { ArrowRight, ChevronLeft, GripVertical, MoreHorizontal, Plus } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { DateField } from "@/components/common/date-field";
import { ResponsiveDialog } from "@/components/common/responsive-dialog";
import { DetailSkeleton } from "@/components/common/skeletons";
import { StatusArt } from "@/components/common/status-art";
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
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { num, shortDate } from "@/lib/format";
import { useShowXp } from "@/lib/preferences";
import { useToday } from "@/lib/use-today";
import { cn } from "@/lib/utils";
import {
  type GoalDetail,
  type GoalStep,
  useAddStep,
  useDeleteGoal,
  useDeleteStep,
  useGoal,
  useLinkOptions,
  useReorderSteps,
  useUpdateGoal,
  useUpdateStep,
} from "./api";
import { GoalDialog } from "./goal-dialog";
import {
  Bar,
  draftFromStep,
  draftToInput,
  KindToggle,
  LinkChip,
  LinkFields,
  linkSentence,
  newDraft,
  resolved,
  SizeBadge,
  type StepDraft,
  valueText,
  XpPill,
} from "./parts";

const STATUS_TEXT = { active: "Active", done: "Done", paused: "Paused", dropped: "Dropped" } as const;

export function GoalDetailView() {
  const { id } = useParams<{ id: string }>();
  const { workspace } = useWorkspace();
  const today = useToday();
  const ws = workspace?.id;
  const q = useGoal(ws, id);
  if (!ws || !today || q.isPending) return <DetailSkeleton tiles={0} />;
  if (!q.data)
    return (
      <Card className="mx-auto grid w-full max-w-lg justify-items-center gap-3 px-6 py-12 text-center">
        <StatusArt kind="not-found" className="mb-1 w-24" />
        <p className="font-medium">This goal isn't here</p>
        <p className="text-muted-foreground text-sm">It may have been deleted, or it belongs to another workspace.</p>
        <Button variant="outline" asChild>
          <Link href="/goals">All goals</Link>
        </Button>
      </Card>
    );
  return <Detail ws={ws} today={today} goal={q.data} canWrite={workspace?.role !== "viewer"} />;
}

function Detail({ ws, today, goal, canWrite }: { ws: string; today: string; goal: GoalDetail; canWrite: boolean }) {
  const showXp = useShowXp();
  const router = useRouter();
  const update = useUpdateGoal(ws);
  const del = useDeleteGoal(ws);
  const [editOpen, setEditOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [stepDialog, setStepDialog] = useState<{ step: GoalStep | null } | null>(null);
  const resting = goal.status === "paused" || goal.status === "dropped";
  const firstLinked = goal.steps.map((s) => resolved(s.link)).find((l) => l && l.current !== null);

  return (
    <div className="mx-auto grid w-full max-w-5xl grid-cols-[minmax(0,1fr)] gap-6">
      <div>
        <Button variant="ghost" size="sm" className="-ml-2" asChild>
          <Link href={`/goals?year=${goal.dueDate.slice(0, 4)}`}>
            <ChevronLeft /> All goals
          </Link>
        </Button>
      </div>
      <header className="-mt-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-semibold text-2xl tracking-tight">{goal.title}</h1>
          <p className="text-muted-foreground text-sm">
            {goal.status === "done" && goal.statusOn
              ? `Done ${shortDate(goal.statusOn)}`
              : `Due ${shortDate(goal.dueDate)} · ${STATUS_TEXT[goal.status]}`}
            {goal.mine ? "" : " · added by someone else"}
          </p>
        </div>
        {canWrite && (
          <div className="flex items-center gap-2">
            {resting && (
              <Button onClick={() => update.mutate({ id: goal.id, status: "active" })} disabled={update.isPending}>
                <ArrowRight /> Resume
              </Button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" aria-label="Goal actions">
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => setEditOpen(true)}>Edit goal</DropdownMenuItem>
                {goal.status === "active" && (
                  <>
                    <DropdownMenuItem onSelect={() => update.mutate({ id: goal.id, status: "paused" })}>
                      Pause
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => update.mutate({ id: goal.id, status: "dropped" })}>
                      Drop
                    </DropdownMenuItem>
                  </>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onSelect={() => setConfirm(true)}>
                  Delete goal
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )}
      </header>

      {resting && (
        <p className="rounded-md border px-4 py-3 text-muted-foreground text-sm">
          {goal.status === "paused" ? "Paused" : "Dropped"}
          {goal.statusOn ? ` on ${shortDate(goal.statusOn)}` : ""}. Nothing here counts against you
          {showXp ? "; the XP already earned stays" : ""}. Linked steps wait until you resume.
        </p>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <div className="grid gap-6">
          <Steps
            ws={ws}
            goal={goal}
            canWrite={canWrite && !resting}
            onAdd={() => setStepDialog({ step: null })}
            onEdit={(s) => setStepDialog({ step: s })}
          />
          {goal.why && (
            <Card className="gap-2 p-5">
              <h2 className="font-medium">Why</h2>
              <p className="whitespace-pre-wrap text-sm">{goal.why}</p>
            </Card>
          )}
        </div>
        <div className="grid gap-6">
          <Card className="gap-3 p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-medium">Progress</h2>
                {firstLinked && (
                  <p className="text-muted-foreground text-sm">
                    Now {valueText(firstLinked.current!, firstLinked.unit)}
                  </p>
                )}
              </div>
              <SizeBadge goal={goal} />
            </div>
            <Bar value={goal.done} total={goal.total} />
            {showXp && (
              <p className="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground text-xs">
                <span>
                  XP so far <span className="font-medium text-foreground tabular-nums">{num(goal.xpEarned)}</span>
                </span>
                <span>
                  {goal.bonus.paidOn
                    ? `Bonus +${goal.bonus.amount} paid ${shortDate(goal.bonus.paidOn)}`
                    : goal.bonus.dueOn
                      ? `Bonus +${goal.bonus.amount} arrives ${shortDate(goal.bonus.dueOn)}`
                      : `Bonus on finish +${goal.bonus.amount}`}
                </span>
              </p>
            )}
            {showXp && goal.bonus.size !== goal.size && (
              <p className="text-muted-foreground text-xs">
                A {goal.size} goal needs more steps for its full bonus, so the {goal.bonus.size} bonus applies for now.
              </p>
            )}
          </Card>
          <Card className="gap-0 p-0">
            <div className="px-5 pt-4 pb-2">
              <h2 className="font-medium">Activity</h2>
              <p className="text-muted-foreground text-sm">Newest first</p>
            </div>
            <ul className="pb-2">
              {goal.activity.map((a) => (
                <li
                  key={`${a.on}-${a.text}`}
                  className="flex items-baseline justify-between gap-3 border-t px-5 py-2.5 text-sm first:border-t-0"
                >
                  <span className="min-w-0">{a.text}</span>
                  <span className="shrink-0 text-muted-foreground text-xs tabular-nums">{shortDate(a.on)}</span>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>

      <GoalDialog ws={ws} today={today} open={editOpen} onOpenChange={setEditOpen} goal={goal} />
      <StepDialog ws={ws} goal={goal} state={stepDialog} onClose={() => setStepDialog(null)} />
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{goal.title}”?</AlertDialogTitle>
            <AlertDialogDescription>
              {showXp
                ? `Its steps go too, and the ${num(goal.xpEarned)} XP it earned is taken back. To keep the XP, drop the goal instead.`
                : "Its steps go too. To keep it for later, drop the goal instead."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="danger"
              onClick={() => del.mutate(goal.id, { onSuccess: () => router.push("/goals") })}
            >
              Delete goal
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function Steps({
  ws,
  goal,
  canWrite,
  onAdd,
  onEdit,
}: {
  ws: string;
  goal: GoalDetail;
  canWrite: boolean;
  onAdd: () => void;
  onEdit: (s: GoalStep) => void;
}) {
  const tick = useUpdateStep(ws);
  const del = useDeleteStep(ws);
  const reorder = useReorderSteps(ws);
  const ids = goal.steps.map((s) => s.id);
  const save = (next: string[]) => {
    if (next.join() !== ids.join()) reorder.mutate({ id: goal.id, ids: next });
  };
  const move = (i: number, by: number) => {
    const next = [...ids];
    const [x] = next.splice(i, 1);
    next.splice(i + by, 0, x!);
    save(next);
  };
  const firstOpen = goal.steps.findIndex((s) => !s.done);
  return (
    <Card className="gap-0 p-0">
      <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-2">
        <div>
          <h2 className="font-medium">Steps</h2>
          <p className="text-muted-foreground text-sm">
            {goal.done} of {goal.total} done · tick a manual step, linked steps tick themselves
          </p>
        </div>
        {canWrite && (
          <Button variant="ghost" size="sm" onClick={onAdd} disabled={goal.total >= 20}>
            <Plus /> Add step
          </Button>
        )}
      </div>
      <DragDropProvider onDragEnd={(e) => !e.canceled && save(moveItems(ids, e))}>
        <ul>
          {goal.steps.map((s, i) => {
            const linkedLive = !!resolved(s.link);
            return (
              <SortableStep key={s.id} id={s.id} index={i} title={s.title} canDrag={canWrite && goal.steps.length > 1}>
                <Checkbox
                  className="mt-0.5"
                  checked={s.done}
                  disabled={!canWrite || linkedLive || tick.isPending}
                  aria-label={linkedLive ? `${s.title}, ticks itself` : `${s.done ? "Untick" : "Tick"} ${s.title}`}
                  onCheckedChange={(v) => tick.mutate({ id: goal.id, stepId: s.id, done: v === true, title: s.title })}
                />
                <div className="grid min-w-0 flex-1 gap-1">
                  <span className={cn("text-sm", s.done && "text-muted-foreground line-through")}>{s.title}</span>
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground text-xs">
                    <span>
                      {s.done && s.doneOn
                        ? `Done ${shortDate(s.doneOn)}${s.auto ? ", by itself" : s.doneBy && !goal.mine ? ` by ${s.doneBy.name}` : ""}`
                        : s.dueDate
                          ? `Due ${shortDate(s.dueDate)}`
                          : i === firstOpen
                            ? "Next step"
                            : "Open"}
                    </span>
                    <LinkChip step={s} />
                  </span>
                  {s.link && !s.done && (
                    <span className="text-muted-foreground text-xs">{linkSentence(s, goal.startDate)}</span>
                  )}
                </div>
                <XpPill earned={s.xp} />
                {canWrite && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="-my-1 size-7"
                        aria-label={`Actions for ${s.title}`}
                      >
                        <MoreHorizontal className="size-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => onEdit(s)}>Edit step</DropdownMenuItem>
                      <DropdownMenuItem disabled={i === 0} onSelect={() => move(i, -1)}>
                        Move up
                      </DropdownMenuItem>
                      <DropdownMenuItem disabled={i === goal.steps.length - 1} onSelect={() => move(i, 1)}>
                        Move down
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        variant="destructive"
                        disabled={goal.steps.length === 1 || !goal.mine}
                        onSelect={() => del.mutate({ id: goal.id, stepId: s.id })}
                      >
                        Remove step
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </SortableStep>
            );
          })}
        </ul>
      </DragDropProvider>
    </Card>
  );
}

/**
 * One step row. Drag the grip (or focus it and use the arrow keys) to reorder; Move up/down stays in the menu
 * for anyone who prefers it.
 */
function SortableStep({
  id,
  index,
  title,
  canDrag,
  children,
}: {
  id: string;
  index: number;
  title: string;
  canDrag: boolean;
  children: React.ReactNode;
}) {
  const { ref, handleRef, isDragSource } = useSortable({ id, index, disabled: !canDrag });
  return (
    <li
      // Without a handle dnd-kit makes the row itself the drag activator (role=button, aria-disabled, a tab stop),
      // which marks the checkbox inside it as disabled; a row that can't be dragged doesn't register at all.
      ref={canDrag ? ref : undefined}
      className={cn(
        "flex min-w-0 items-start gap-3 border-t bg-card py-3 pr-5",
        canDrag ? "pl-2" : "pl-5",
        isDragSource && "relative z-10 rounded-md shadow-md ring-1 ring-border",
      )}
    >
      {canDrag && (
        <button
          ref={handleRef}
          type="button"
          aria-label={`Drag to reorder ${title}`}
          className="-my-0.5 flex h-6 w-5 shrink-0 cursor-grab touch-none items-center justify-center rounded-sm text-muted-foreground/60 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 active:cursor-grabbing"
        >
          <GripVertical className="size-4" />
        </button>
      )}
      {children}
    </li>
  );
}

function StepDialog({
  ws,
  goal,
  state,
  onClose,
}: {
  ws: string;
  goal: GoalDetail;
  state: { step: GoalStep | null } | null;
  onClose: () => void;
}) {
  const [d, setD] = useState<StepDraft>(newDraft());
  const [err, setErr] = useState<string | null>(null);
  const add = useAddStep(ws);
  const update = useUpdateStep(ws);
  const opts = useLinkOptions(ws, !!state && d.linked);
  useEffect(() => {
    if (state) {
      setD(state.step ? draftFromStep(state.step) : newDraft());
      setErr(null);
    }
  }, [state]);
  if (!state) return null;
  const editing = state.step;
  const save = () => {
    const input = draftToInput(d);
    if (typeof input === "string") return setErr(input);
    if (editing) update.mutate({ id: goal.id, stepId: editing.id, ...input }, { onSuccess: onClose });
    else add.mutate({ id: goal.id, ...input }, { onSuccess: onClose });
  };
  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={editing ? "Edit step" : "Add step"}
      description={
        editing?.link && editing.done
          ? "Changing what this step follows starts it over; it ticks again if the number is already reached."
          : "A manual step is ticked by hand. A linked step ticks itself when its number is reached."
      }
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} disabled={add.isPending || update.isPending}>
            {editing ? "Save step" : "Add step"}
          </Button>
        </div>
      }
    >
      <form
        className="grid gap-4 pb-1"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div className="grid gap-2">
          <Label htmlFor="step-title">Step</Label>
          <Input
            id="step-title"
            placeholder="Run 5 km without stopping"
            value={d.title}
            maxLength={120}
            onChange={(e) => setD({ ...d, title: e.target.value })}
            autoFocus
          />
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <div className="grid gap-2">
            <Label htmlFor="step-due">
              Due <span className="font-normal text-muted-foreground">(optional)</span>
            </Label>
            <DateField
              id="step-due"
              value={d.dueDate}
              onChange={(v) => setD({ ...d, dueDate: v })}
              clearable
              className="w-full sm:w-44"
            />
          </div>
          <div className="grid gap-2">
            <span className="font-medium text-sm">Kind</span>
            <KindToggle draft={d} onChange={setD} label="Step kind" />
          </div>
        </div>
        {d.linked && <LinkFields draft={d} onChange={setD} opts={opts.data} idPrefix="step" />}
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
