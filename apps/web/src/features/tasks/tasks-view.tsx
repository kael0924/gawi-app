"use client";
import {
  CalendarClock,
  CheckCheck,
  Columns3,
  Inbox,
  List,
  ListTodo,
  MoreHorizontal,
  Plus,
  Search,
  Sun,
} from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { Empty } from "@/components/common/empty";
import { NameDialog } from "@/components/common/name-dialog";
import { useWorkspace } from "@/components/shell/workspace-context";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { longDate } from "@/lib/format";
import { useShowXp } from "@/lib/preferences";
import { useToday } from "@/lib/use-today";
import { UrlQuery } from "@/lib/use-url-query";
import { cn } from "@/lib/utils";
import {
  type Task,
  useCreateList,
  useDeleteList,
  useMembers,
  useRenameList,
  useTaskLists,
  useTasks,
  useUpdateTask,
  type View,
} from "./api";
import { QuickAdd } from "./quick-add";
import { TaskRow } from "./task-row";
import { TaskSheet } from "./task-sheet";

const VIEWS = [
  { key: "today", label: "Today", icon: Sun },
  { key: "upcoming", label: "Upcoming", icon: CalendarClock },
  { key: "inbox", label: "Inbox", icon: Inbox },
  { key: "completed", label: "Completed", icon: CheckCheck },
] as const;

type Sel = { view: View; list?: string };

export function TasksView() {
  const { workspace } = useWorkspace();
  const ws = workspace?.id;
  const shared = workspace?.kind === "shared";
  const [sel, setSel] = useState<Sel>({ view: "today" });
  const [layout, setLayout] = useState<"list" | "board">("list");
  const [q, setQ] = useState("");
  // From "See all" in search: look through every task, not just today's.
  const fromSearch = (text: string) => {
    setSel({ view: "all" });
    setQ(text);
  };
  const [openId, setOpenId] = useState<string | null>(null);
  const showXp = useShowXp();
  const params = useSearchParams();
  const router = useRouter();
  const linked = params.get("task");
  // Opened from a reminder (/tasks?task=…): show every task so it's found, open it, tidy the URL.
  useEffect(() => {
    if (!linked || !/^[0-9a-f-]{36}$/i.test(linked)) return;
    setSel({ view: "all" });
    setOpenId(linked);
    router.replace("/tasks", { scroll: false });
  }, [linked, router]);
  const today = useToday();
  const lists = useTaskLists(ws);
  const members = useMembers(shared ? ws : undefined);
  const tasks = useTasks(ws, { view: sel.list ? "all" : sel.view, list: sel.list, q: q.trim() || undefined });
  const update = useUpdateTask(ws ?? "");
  const createList = useCreateList(ws ?? "");
  const renameList = useRenameList(ws ?? "");
  const deleteList = useDeleteList(ws ?? "");

  const listName = useMemo(() => new Map(lists.data?.lists.map((l) => [l.id, l.name])), [lists.data]);
  const memberById = useMemo(() => new Map(members.data?.map((m) => [m.id, m])), [members.data]);
  const current = sel.list ? lists.data?.lists.find((l) => l.id === sel.list) : undefined;
  const title = current?.name ?? VIEWS.find((v) => v.key === sel.view)?.label ?? "Tasks";
  const openTask = tasks.data?.find((t) => t.id === openId) ?? null;

  const [dialog, setDialog] = useState<"new" | "rename" | "delete" | null>(null);
  const addList = () => setDialog("new");

  const counts: Record<string, number | undefined> = { inbox: lists.data?.inboxOpen };
  const nav = (
    <nav aria-label="Task views" className="grid gap-0.5">
      {VIEWS.map((v) => (
        <NavButton
          key={v.key}
          active={!sel.list && sel.view === v.key}
          onClick={() => setSel({ view: v.key })}
          icon={v.icon}
          label={v.label}
          count={counts[v.key]}
        />
      ))}
      <div className="mt-4 mb-1 flex items-center justify-between px-2">
        <span className="font-medium text-muted-foreground text-xs">Lists</span>
        <Button size="icon" variant="ghost" className="size-6" aria-label="New list" onClick={addList}>
          <Plus className="size-3.5" />
        </Button>
      </div>
      {lists.data?.lists.map((l) => (
        <NavButton
          key={l.id}
          active={sel.list === l.id}
          onClick={() => setSel({ view: "all", list: l.id })}
          icon={List}
          label={l.name}
          count={l.open}
        />
      ))}
      {lists.data && lists.data.lists.length === 0 && (
        <p className="px-2 text-muted-foreground text-xs">Add lists like Work, Home or Bills.</p>
      )}
    </nav>
  );

  const rows = tasks.data ?? [];
  const groups = groupTasks(rows, sel, today);

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-6 md:grid-cols-[200px_minmax(0,1fr)]">
      <UrlQuery onQuery={fromSearch} />
      <aside className="hidden md:block">{nav}</aside>
      <div className="grid min-w-0 content-start gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <h1 className="truncate font-semibold text-2xl tracking-tight">{title}</h1>
            {current && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="icon" variant="ghost" className="size-8" aria-label="List actions">
                    <MoreHorizontal />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  <DropdownMenuItem onSelect={() => setDialog("rename")}>Rename</DropdownMenuItem>
                  <DropdownMenuItem variant="destructive" onSelect={() => setDialog("delete")}>
                    Delete list
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search"
                aria-label="Search tasks"
                className="h-9 w-40 pl-8 sm:w-52"
              />
            </div>
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              value={layout}
              onValueChange={(v) => v && setLayout(v as typeof layout)}
              aria-label="Layout"
            >
              <ToggleGroupItem value="list" aria-label="List">
                <ListTodo />
              </ToggleGroupItem>
              <ToggleGroupItem value="board" aria-label="Board">
                <Columns3 />
              </ToggleGroupItem>
            </ToggleGroup>
          </div>
        </div>

        <div className="md:hidden">
          <Select
            value={sel.list ? `list:${sel.list}` : sel.view}
            onValueChange={(v) =>
              setSel(v.startsWith("list:") ? { view: "all", list: v.slice(5) } : { view: v as View })
            }
          >
            <SelectTrigger className="w-full" aria-label="Show">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {VIEWS.map((v) => (
                <SelectItem key={v.key} value={v.key}>
                  {v.label}
                </SelectItem>
              ))}
              {!!lists.data?.lists.length && (
                <SelectGroup>
                  <SelectLabel>Lists</SelectLabel>
                  {lists.data.lists.map((l) => (
                    <SelectItem key={l.id} value={`list:${l.id}`}>
                      {l.name}
                    </SelectItem>
                  ))}
                </SelectGroup>
              )}
            </SelectContent>
          </Select>
        </div>

        {ws && today && sel.view !== "completed" && (
          <QuickAdd
            ws={ws}
            today={today}
            lists={lists.data?.lists ?? []}
            defaultListId={sel.list}
            defaultDue={!sel.list && sel.view === "today" ? today : undefined}
          />
        )}

        {tasks.isPending || !ws || !today ? (
          <Card className="gap-0 p-0">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="flex gap-3 border-t px-4 py-3 first:border-t-0">
                <Skeleton className="size-4 rounded-full" />
                <Skeleton className="h-4 flex-1" />
              </div>
            ))}
          </Card>
        ) : tasks.isError ? (
          <Empty
            icon={ListTodo}
            title="Couldn't load tasks"
            action={
              <Button size="sm" variant="outline" onClick={() => tasks.refetch()}>
                Try again
              </Button>
            }
          >
            {tasks.error.message}
          </Empty>
        ) : rows.length === 0 ? (
          <Empty
            bare
            icon={sel.view === "completed" ? CheckCheck : ListTodo}
            title={q ? "No tasks match" : emptyTitle(sel)}
          >
            {q ? "Try another word." : emptyText(sel, showXp)}
          </Empty>
        ) : layout === "board" ? (
          <Board
            tasks={rows}
            onMove={(t, status) => update.mutate({ id: t.id, status })}
            onOpen={(t) => setOpenId(t.id)}
            listName={listName}
            today={today}
          />
        ) : (
          <div className="grid gap-5">
            {groups.map((g) => (
              <section key={g.key} aria-label={g.label}>
                {g.label && (
                  <h2
                    className={cn(
                      "mb-2 font-medium text-sm",
                      g.tone === "late" ? "text-destructive" : "text-muted-foreground",
                    )}
                  >
                    {g.label} <span className="font-normal">· {g.items.length}</span>
                  </h2>
                )}
                <Card className="gap-0 p-0">
                  <ul>
                    {g.items.map((t) => (
                      <TaskRow
                        key={t.id}
                        task={t}
                        today={today}
                        listName={t.listId ? listName.get(t.listId) : undefined}
                        assignee={t.assigneeId ? memberById.get(t.assigneeId) : undefined}
                        showList={!sel.list}
                        onToggle={(done) => update.mutate({ id: t.id, status: done ? "done" : "todo" })}
                        onOpen={() => setOpenId(t.id)}
                      />
                    ))}
                  </ul>
                </Card>
              </section>
            ))}
          </div>
        )}
      </div>
      <NameDialog
        open={dialog === "new" || dialog === "rename"}
        onOpenChange={(o) => !o && setDialog(null)}
        title={dialog === "rename" ? "Rename list" : "New list"}
        placeholder="Work, Home or Bills"
        initial={dialog === "rename" ? (current?.name ?? "") : ""}
        submitLabel={dialog === "rename" ? "Save" : "Add list"}
        onSubmit={(name) => {
          if (dialog === "rename" && current)
            renameList.mutate({ id: current.id, name }, { onSuccess: () => setDialog(null) });
          else
            createList.mutate(
              { name },
              {
                onSuccess: (l) => {
                  setDialog(null);
                  setSel({ view: "all", list: l.id });
                },
              },
            );
        }}
      />
      <ConfirmDialog
        open={dialog === "delete"}
        onOpenChange={(o) => !o && setDialog(null)}
        title={`Delete "${current?.name ?? ""}"?`}
        description="Its tasks move to the Inbox. Nothing else is deleted."
        confirmLabel="Delete list"
        onConfirm={() => current && deleteList.mutate(current.id, { onSuccess: () => setSel({ view: "inbox" }) })}
      />
      {ws && (
        <TaskSheet
          ws={ws}
          task={openTask}
          lists={lists.data?.lists ?? []}
          members={members.data ?? []}
          shared={shared}
          onClose={() => setOpenId(null)}
        />
      )}
    </div>
  );
}

function NavButton({
  active,
  onClick,
  icon: Icon,
  label,
  count,
}: {
  active: boolean;
  onClick: () => void;
  icon: typeof Sun;
  label: string;
  count?: number;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-8 items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-accent",
        active && "bg-accent font-medium",
      )}
    >
      <Icon className="size-4 text-muted-foreground" />
      <span className="flex-1 truncate">{label}</span>
      {!!count && <span className="text-muted-foreground text-xs tabular-nums">{count}</span>}
    </button>
  );
}

type Group = { key: string; label: string; tone?: "late"; items: Task[] };
function groupTasks(rows: Task[], sel: Sel, today: string): Group[] {
  if (sel.view === "today" && !sel.list) {
    const late = rows.filter((t) => t.dueDate && t.dueDate < today);
    const now = rows.filter((t) => !t.dueDate || t.dueDate >= today);
    return [
      ...(late.length ? [{ key: "late", label: "Overdue", tone: "late" as const, items: late }] : []),
      ...(now.length ? [{ key: "today", label: late.length ? "Today" : "", items: now }] : []),
    ];
  }
  if (sel.view === "upcoming" && !sel.list) {
    const by = new Map<string, Task[]>();
    for (const t of rows) by.set(t.dueDate!, [...(by.get(t.dueDate!) ?? []), t]);
    return [...by].map(([d, items]) => ({ key: d, label: longDate(d), items }));
  }
  if (sel.list) {
    const open = rows.filter((t) => t.status !== "done");
    const done = rows.filter((t) => t.status === "done");
    return [
      ...(open.length ? [{ key: "open", label: "", items: open }] : []),
      ...(done.length ? [{ key: "done", label: "Completed", items: done }] : []),
    ];
  }
  return [{ key: "all", label: "", items: rows }];
}

const emptyTitle = (s: Sel) =>
  s.list
    ? "This list is empty"
    : (
        {
          today: "Nothing due today",
          upcoming: "Nothing coming up",
          inbox: "Inbox is clear",
          completed: "Nothing completed yet",
          all: "No tasks",
        } as const
      )[s.view];
const emptyText = (s: Sel, showXp: boolean) =>
  s.list
    ? "Add a task above."
    : (
        {
          today: "Enjoy the free time, or add something above.",
          upcoming: "Tasks with a future date show up here.",
          inbox: "Tasks without a list land here.",
          completed: `Ticked tasks show up here.${showXp ? " Each one earns 10 XP." : ""}`,
          all: "",
        } as const
      )[s.view];

const COLUMNS = [
  { key: "todo", label: "To do" },
  { key: "doing", label: "Doing" },
  { key: "done", label: "Done" },
] as const;
function Board({
  tasks,
  onMove,
  onOpen,
  listName,
  today,
}: {
  tasks: Task[];
  onMove: (t: Task, s: "todo" | "doing" | "done") => void;
  onOpen: (t: Task) => void;
  listName: Map<string, string>;
  today: string;
}) {
  return (
    <div className="grid gap-3 md:grid-cols-3">
      {COLUMNS.map((c) => {
        const items = tasks.filter((t) => t.status === c.key);
        return (
          <section key={c.key} aria-label={c.label} className="grid content-start gap-2 rounded-lg bg-muted/50 p-2">
            <h2 className="px-1 font-medium text-muted-foreground text-sm">
              {c.label} <span className="font-normal">· {items.length}</span>
            </h2>
            {items.map((t) => (
              <Card key={t.id} className="gap-2 p-3">
                <button
                  type="button"
                  className="text-left font-medium text-sm hover:underline"
                  onClick={() => onOpen(t)}
                >
                  {t.title}
                </button>
                <div className="flex items-center justify-between gap-2 text-muted-foreground text-xs">
                  <span className="truncate">
                    {t.dueDate
                      ? t.dueDate < today && t.status !== "done"
                        ? "Overdue"
                        : t.dueDate === today
                          ? "Today"
                          : t.dueDate
                      : "No date"}
                    {" · "}
                    {t.listId ? listName.get(t.listId) : "Inbox"}
                  </span>
                  <Select value={t.status} onValueChange={(v) => onMove(t, v as "todo")}>
                    <SelectTrigger size="sm" className="h-7 w-auto text-xs" aria-label={`Move ${t.title}`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {COLUMNS.map((x) => (
                        <SelectItem key={x.key} value={x.key}>
                          {x.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </Card>
            ))}
            {items.length === 0 && <p className="px-1 py-3 text-muted-foreground text-xs">Nothing here.</p>}
          </section>
        );
      })}
    </div>
  );
}
