"use client";
import { parseQuickAdd } from "@gawi/validation";
import { CalendarDays, Clock, Flag, Hash, Plus, Repeat } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCreateList, useCreateTask } from "./api";
import { dueLabel, time12 } from "./dates";

/** Type it the way you'd say it; the chips show what Gawi understood before you press Enter. */
export function QuickAdd({
  ws,
  today,
  lists,
  defaultListId,
  defaultDue,
}: {
  ws: string;
  today: string;
  lists: { id: string; name: string }[];
  defaultListId?: string;
  defaultDue?: string;
}) {
  const [text, setText] = useState("");
  const create = useCreateTask(ws);
  const createList = useCreateList(ws);
  const p = parseQuickAdd(text, today);
  const match = p.list ? lists.find((l) => l.name.toLowerCase() === p.list!.toLowerCase()) : undefined;
  const due = dueLabel(p.dueDate ?? defaultDue ?? null, today);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!p.title) return;
    let listId = match?.id ?? defaultListId ?? null;
    if (p.list && !match) listId = (await createList.mutateAsync({ name: p.list })).id;
    create.mutate(
      {
        title: p.title,
        dueDate: p.dueDate ?? defaultDue ?? null,
        dueTime: p.dueTime,
        priority: p.priority,
        listId,
        recurrence: p.recurrence,
      },
      { onSuccess: () => setText("") },
    );
  };

  const chips = [
    due && { icon: CalendarDays, text: due.text },
    p.dueTime && { icon: Clock, text: time12(p.dueTime) },
    p.priority > 0 && { icon: Flag, text: ["", "High", "Medium", "Low"][p.priority] },
    p.list && { icon: Hash, text: match ? match.name : `${p.list} (new list)` },
    p.recurrence && { icon: Repeat, text: "Repeats" },
  ].filter(Boolean) as { icon: typeof Flag; text: string }[];

  return (
    <form onSubmit={submit} className="grid gap-2">
      <div className="flex gap-2">
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Add a task, e.g. Pay Meralco fri 5pm p1 #bills every month"
          aria-label="New task"
          maxLength={200}
        />
        <Button type="submit" aria-label="Add task" disabled={!p.title || create.isPending}>
          <Plus /> <span className="hidden sm:inline">Add</span>
        </Button>
      </div>
      {text && chips.length > 0 && (
        <div className="flex flex-wrap gap-1.5" aria-live="polite">
          {chips.map((c) => (
            <span key={c.text} className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-xs">
              <c.icon className="size-3" />
              {c.text}
            </span>
          ))}
        </div>
      )}
    </form>
  );
}
