"use client";
import { CalendarDays, Flag, ListChecks, Repeat } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import type { Member, Task } from "./api";
import { dueLabel, time12 } from "./dates";

const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

const PRIO_CLASS = ["", "text-destructive", "text-warn", "text-muted-foreground"];
const PRIO_TEXT = ["", "High", "Medium", "Low"];

export function TaskRow({
  task: t,
  today,
  listName,
  assignee,
  onToggle,
  onOpen,
  showList,
}: {
  task: Task;
  today: string;
  listName?: string;
  assignee?: Member;
  onToggle: (done: boolean) => void;
  onOpen: () => void;
  showList: boolean;
}) {
  const done = t.status === "done";
  const due = dueLabel(t.dueDate, today);
  const subDone = t.subtasks.filter((s) => s.done).length;
  return (
    <li className="group flex items-start gap-3 border-t px-4 py-2.5 first:border-t-0 hover:bg-accent/40">
      <Checkbox
        className="mt-0.5 rounded-full"
        checked={done}
        onCheckedChange={(c) => onToggle(c === true)}
        aria-label={done ? `Mark "${t.title}" not done` : `Complete "${t.title}"`}
      />
      <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-left">
        <span className={cn("block truncate text-sm", done && "text-muted-foreground line-through")}>{t.title}</span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-muted-foreground text-xs">
          {due && (
            <span
              className={cn(
                "inline-flex items-center gap-1",
                !done && due.tone === "late" && "text-destructive",
                !done && due.tone === "today" && "text-ok",
              )}
            >
              <CalendarDays className="size-3" />
              {due.tone === "late" && !done ? `Overdue · ${due.text}` : due.text}
              {t.dueTime && ` · ${time12(t.dueTime)}`}
            </span>
          )}
          {t.priority > 0 && (
            <span className={cn("inline-flex items-center gap-1", PRIO_CLASS[t.priority])}>
              <Flag className="size-3" />
              {PRIO_TEXT[t.priority]}
            </span>
          )}
          {t.repeatText && (
            <span className="inline-flex items-center gap-1">
              <Repeat className="size-3" />
              {t.repeatText}
            </span>
          )}
          {t.subtasks.length > 0 && (
            <span className="inline-flex items-center gap-1">
              <ListChecks className="size-3" />
              {subDone}/{t.subtasks.length}
            </span>
          )}
          {showList && <span>{listName ?? "Inbox"}</span>}
        </span>
      </button>
      {assignee && (
        <Avatar className="size-6" title={`Assigned to ${assignee.name}`}>
          <AvatarFallback className="text-[10px]">{initials(assignee.name)}</AvatarFallback>
        </Avatar>
      )}
    </li>
  );
}
