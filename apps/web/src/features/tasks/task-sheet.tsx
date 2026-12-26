"use client";
import { Plus, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { DateField, TimeField } from "@/components/common/date-field";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { Attachments } from "@/features/files/attachments";
import { TaskReminders } from "@/features/reminders/reminders";
import { useIsMobile } from "@/hooks/use-mobile";
import { useToday } from "@/lib/use-today";
import { type Member, type Task, useDeleteTask, useUpdateTask } from "./api";
import { PRIORITY, rebaseRepeat, repeatOptions } from "./dates";

export function TaskSheet({
  ws,
  task,
  lists,
  members,
  shared,
  onClose,
}: {
  ws: string;
  task: Task | null;
  lists: { id: string; name: string }[];
  members: Member[];
  shared: boolean;
  onClose: () => void;
}) {
  const mobile = useIsMobile();
  const open = !!task;
  const body = task ? (
    <Editor key={task.id} ws={ws} task={task} lists={lists} members={members} shared={shared} onClose={onClose} />
  ) : null;
  // Title and notes save on blur: blur first so an edit still being typed is saved before the sheet unmounts.
  const close = () => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    onClose();
  };
  if (mobile)
    return (
      <Drawer open={open} onOpenChange={(o) => !o && close()}>
        <DrawerContent>
          <DrawerHeader className="text-left group-data-[vaul-drawer-direction=bottom]/drawer-content:text-left">
            <DrawerTitle>Task</DrawerTitle>
            <DrawerDescription className="sr-only">Edit task details</DrawerDescription>
          </DrawerHeader>
          {/* Scrolling inside the sheet must not drag it closed (and lose the last edit). */}
          <div
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
            data-vaul-no-drag
          >
            {body}
          </div>
        </DrawerContent>
      </Drawer>
    );
  return (
    <Sheet open={open} onOpenChange={(o) => !o && close()}>
      <SheetContent className="w-full gap-0 sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Task</SheetTitle>
          <SheetDescription className="sr-only">Edit task details</SheetDescription>
        </SheetHeader>
        <div className="overflow-y-auto px-4 pb-6">{body}</div>
      </SheetContent>
    </Sheet>
  );
}

function Editor({
  ws,
  task: t,
  lists,
  members,
  shared,
  onClose,
}: {
  ws: string;
  task: Task;
  lists: { id: string; name: string }[];
  members: Member[];
  shared: boolean;
  onClose: () => void;
}) {
  const update = useUpdateTask(ws);
  const today = useToday();
  const del = useDeleteTask(ws);
  const [title, setTitle] = useState(t.title);
  const [notes, setNotes] = useState(t.notes ?? "");
  const [subtasks, setSubtasks] = useState(t.subtasks);
  const [newSub, setNewSub] = useState("");
  const [confirm, setConfirm] = useState(false);
  useEffect(() => setSubtasks(t.subtasks), [t.subtasks]);

  const save = (patch: Parameters<typeof update.mutate>[0] extends infer P ? Omit<P & object, "id"> : never) =>
    update.mutate({ id: t.id, ...patch });
  const saveSubs = (next: typeof subtasks) => {
    setSubtasks(next);
    save({ subtasks: next });
  };
  const repeats = repeatOptions(t.dueDate ?? (today || null));
  const repeatValue = t.recurrence ?? "none";
  const knownRepeat = repeats.some((r) => r.value === repeatValue);

  return (
    <div className="grid gap-4">
      <div className="flex items-start gap-3">
        <Checkbox
          className="mt-2.5 rounded-full"
          checked={t.status === "done"}
          onCheckedChange={(c) => save({ status: c === true ? "done" : "todo" })}
          aria-label="Done"
        />
        <Input
          aria-label="Title"
          placeholder="Task name"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={() => title.trim() && title !== t.title && save({ title: title.trim() })}
          className="h-10 border-0 px-0 font-medium text-base shadow-none focus-visible:ring-0"
          maxLength={200}
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="ts-due">Due date</Label>
          <DateField
            id="ts-due"
            value={t.dueDate}
            onChange={(v) =>
              save({
                dueDate: v || null,
                ...(t.recurrence ? { recurrence: rebaseRepeat(t.recurrence, t.dueDate, v || null) } : {}),
              })
            }
            clearable
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="ts-time">Time</Label>
          <TimeField
            id="ts-time"
            value={t.dueTime}
            onChange={(v) => save({ dueTime: v || null })}
            disabled={!t.dueDate}
            clearable
          />
        </div>
        <div className="grid gap-1.5">
          <Label>Priority</Label>
          <Select value={String(t.priority)} onValueChange={(v) => save({ priority: Number(v) })}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PRIORITY.map((p) => (
                <SelectItem key={p.value} value={String(p.value)}>
                  {p.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-1.5">
          <Label>List</Label>
          <Select value={t.listId ?? "inbox"} onValueChange={(v) => save({ listId: v === "inbox" ? null : v })}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="inbox">Inbox</SelectItem>
              {lists.map((l) => (
                <SelectItem key={l.id} value={l.id}>
                  {l.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="col-span-2 grid gap-1.5">
          <Label>Repeat</Label>
          <Select
            value={repeatValue}
            onValueChange={(v) =>
              save({
                recurrence: v === "none" ? null : v,
                ...(v !== "none" && !t.dueDate ? { dueDate: today } : {}),
              })
            }
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {!knownRepeat && <SelectItem value={repeatValue}>{t.repeatText ?? "Custom"}</SelectItem>}
              {repeats.map((r) => (
                <SelectItem key={r.value} value={r.value}>
                  {r.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {shared && (
          <div className="col-span-2 grid gap-1.5">
            <Label>Assigned to</Label>
            <Select value={t.assigneeId ?? "none"} onValueChange={(v) => save({ assigneeId: v === "none" ? null : v })}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Nobody</SelectItem>
                {members.map((m) => (
                  <SelectItem key={m.id} value={m.id}>
                    {m.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor="ts-notes">Notes</Label>
        <Textarea
          id="ts-notes"
          placeholder="Details, links or a checklist"
          rows={4}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          onBlur={() => notes !== (t.notes ?? "") && save({ notes: notes || null })}
          maxLength={5000}
        />
      </div>

      <Attachments ws={ws} target="task" id={t.id} />

      <div className="grid gap-1.5">
        <Label>Steps</Label>
        <ul className="grid gap-1">
          {subtasks.map((s) => (
            <li key={s.id} className="flex items-center gap-2">
              <Checkbox
                id={`sub-${s.id}`}
                checked={s.done}
                onCheckedChange={(c) => saveSubs(subtasks.map((x) => (x.id === s.id ? { ...x, done: c === true } : x)))}
              />
              <label
                htmlFor={`sub-${s.id}`}
                className={`flex-1 text-sm ${s.done ? "text-muted-foreground line-through" : ""}`}
              >
                {s.title}
              </label>
              <Button
                size="icon"
                variant="ghost"
                className="size-7"
                aria-label={`Remove ${s.title}`}
                onClick={() => saveSubs(subtasks.filter((x) => x.id !== s.id))}
              >
                <X className="size-3.5" />
              </Button>
            </li>
          ))}
        </ul>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!newSub.trim()) return;
            saveSubs([...subtasks, { id: crypto.randomUUID().slice(0, 12), title: newSub.trim(), done: false }]);
            setNewSub("");
          }}
        >
          <Input
            value={newSub}
            onChange={(e) => setNewSub(e.target.value)}
            placeholder="Add a step"
            aria-label="New step"
            maxLength={200}
          />
          <Button type="submit" size="icon" variant="outline" aria-label="Add step" disabled={!newSub.trim()}>
            <Plus />
          </Button>
        </form>
      </div>

      <TaskReminders
        ws={ws}
        taskId={t.id}
        dueDate={t.dueDate}
        dueTime={t.dueTime}
        done={t.status === "done"}
        shared={shared}
      />

      <div className="flex items-center justify-between border-t pt-4">
        <span className="text-muted-foreground text-xs">
          {t.status === "done" && t.completedAt
            ? `Done ${new Date(t.completedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`
            : ""}
        </span>
        {confirm ? (
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => setConfirm(false)}>
              Keep
            </Button>
            <Button size="sm" variant="destructive" onClick={() => del.mutate(t.id, { onSuccess: onClose })}>
              Delete task
            </Button>
          </div>
        ) : (
          <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setConfirm(true)}>
            <Trash2 /> Delete
          </Button>
        )}
      </div>
    </div>
  );
}
