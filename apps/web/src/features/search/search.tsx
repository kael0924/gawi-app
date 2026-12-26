"use client";
import { formatPesos } from "@gawi/validation";
import { keepPreviousData } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useCallback, useDeferredValue, useEffect, useMemo, useState } from "react";
import { openQuickLog } from "@/components/shell/quick-log";
import { useWorkspace } from "@/components/shell/workspace-context";
import { moodName } from "@/features/diary/display";
import { useCreateNote } from "@/features/notes/api";
import { useCreateTask } from "@/features/tasks/api";
import { dueLabel, time12 } from "@/features/tasks/dates";
import { call, client, type InferResponseType } from "@/lib/client";
import { longDate, num, shortDate } from "@/lib/format";
import { useQuery } from "@/lib/query";
import { RECENT_SEARCH_PREFIX } from "@/lib/sign-out";
import { useToday } from "@/lib/use-today";
import { type PaletteState, type SearchGroup, type SearchHit, SearchPalette } from "./search-palette";

// Global search: ⌘K (Ctrl K) or the header button opens it anywhere in the app. One request searches tasks,
// calendar, goals, notes, diary, trackers and money in the current workspace; nothing is fetched until the box is open and something is typed.
export const OPEN_SEARCH = "gawi:search";
export const openSearch = () => window.dispatchEvent(new Event(OPEN_SEARCH));

const s = client.api.w[":workspaceId"].search;
type Found = InferResponseType<typeof s.$get, 200>;

const GOAL_STATUS: Record<string, string> = { done: "Done", paused: "Paused", dropped: "Dropped" };

const RECENT_MAX = 5;
const recentKey = (ws: string) => `${RECENT_SEARCH_PREFIX}${ws}`;
function readRecent(ws: string): SearchHit[] {
  try {
    const v = JSON.parse(localStorage.getItem(recentKey(ws)) ?? "[]");
    return Array.isArray(v)
      ? v.filter((h) => h && typeof h.href === "string" && h.href.startsWith("/")).slice(0, RECENT_MAX)
      : [];
  } catch {
    return [];
  }
}

/** Waits until typing pauses so each keystroke doesn't send a request. */
function useDebounced(value: string, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), value ? ms : 0);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

function toGroups(found: Found, today: string, q: string): SearchGroup[] {
  const groups: SearchGroup[] = [];
  const task = found.tasks.items.map<SearchHit>((t) => {
    const due = dueLabel(t.dueDate, today)?.text;
    return {
      id: t.id,
      kind: "task",
      title: t.title,
      meta: t.done ? "Done" : due ? [due, time12(t.dueTime)].filter(Boolean).join(", ") : undefined,
      href: `/tasks?task=${t.id}`,
    };
  });
  if (task.length) groups.push({ kind: "task", hits: task, total: found.tasks.total });
  const event = found.events.items.map<SearchHit>((e) => {
    // A repeating event's first date may be long past: open the agenda from today, where its next one shows.
    const day = e.repeats && e.startDate < today ? today : e.startDate;
    const when = e.startDate === today ? "Today" : shortDate(e.startDate);
    return {
      id: e.id,
      kind: "event",
      title: e.title,
      meta: e.repeats ? "Repeats" : [when, !e.allDay && time12(e.startTime)].filter(Boolean).join(", "),
      href: `/calendar?view=agenda&date=${day}`,
    };
  });
  if (event.length) groups.push({ kind: "event", hits: event, total: found.events.total });
  const goal = found.goals.items.map<SearchHit>((g) => ({
    id: g.id,
    kind: "goal",
    title: g.title,
    meta: g.status === "active" ? `Due ${shortDate(g.dueDate)}` : (GOAL_STATUS[g.status] ?? undefined),
    href: `/goals/${g.id}`,
  }));
  if (goal.length) groups.push({ kind: "goal", hits: goal, total: found.goals.total });
  const note = found.notes.items.map<SearchHit>((n) => ({
    id: n.id,
    kind: "note",
    title: n.title || "Untitled",
    snippet: n.snippet || undefined,
    meta: shortDate(new Date(n.updatedAt).toLocaleDateString("en-CA")),
    href: `/notes/${n.id}`,
  }));
  if (note.length) groups.push({ kind: "note", hits: note, total: found.notes.total });
  const diary = (found.diary?.items ?? []).map<SearchHit>((d) => ({
    id: d.date,
    kind: "diary",
    title: longDate(d.date),
    snippet: d.snippet || undefined,
    meta: moodName(d.mood) ?? undefined,
    href: `/diary/${d.date}`,
  }));
  if (diary.length && found.diary) groups.push({ kind: "diary", hits: diary, total: found.diary.total });
  const tracker = (found.trackers?.items ?? []).map<SearchHit>((t) => ({
    id: t.id,
    kind: "tracker",
    title: t.name,
    meta:
      t.goalValue != null && t.type !== "yes_no" ? `Goal ${num(t.goalValue)}${t.unit ? ` ${t.unit}` : ""}` : undefined,
    href: `/trackers/${t.id}`,
  }));
  if (tracker.length && found.trackers) groups.push({ kind: "tracker", hits: tracker, total: found.trackers.total });
  const money = found.money.items.map<SearchHit>((x) => ({
    id: x.id,
    kind: "money",
    title: x.payee || x.note || (x.type === "transfer" ? "Transfer" : "Transaction"),
    meta:
      x.type === "transfer"
        ? formatPesos(x.amount)
        : formatPesos(x.type === "expense" ? -x.amount : x.amount, { sign: true }),
    tone: x.type === "income" ? "in" : x.type === "expense" ? "out" : undefined,
    // A transaction has no page of its own: open the list filtered to what it's called.
    href: `/money/transactions?q=${encodeURIComponent((x.payee || x.note || q).slice(0, 100))}`,
  }));
  if (money.length) groups.push({ kind: "money", hits: money, total: found.money.total });
  return groups;
}

/** Mounted once in the app shell: listens for ⌘K and the header button. */
export function GlobalSearch() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const show = () => setOpen(true);
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener(OPEN_SEARCH, show);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener(OPEN_SEARCH, show);
      window.removeEventListener("keydown", onKey);
    };
  }, []);
  // The searching parts only exist while the box is open.
  return open ? <OpenSearch onClose={() => setOpen(false)} /> : null;
}

function OpenSearch({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const { workspace } = useWorkspace();
  const ws = workspace?.id ?? "";
  const personal = workspace?.kind === "personal";
  const canEdit = !!workspace && !workspace.role.split(",").every((r) => r.trim() === "viewer");
  const today = useToday();
  const [query, setQuery] = useState("");
  const q = useDeferredValue(useDebounced(query.trim().slice(0, 100), 160));
  const [recent, setRecent] = useState<SearchHit[]>([]);
  useEffect(() => setRecent(ws ? readRecent(ws) : []), [ws]);
  const createTask = useCreateTask(ws);
  const createNote = useCreateNote(ws);

  const found = useQuery({
    queryKey: ["search", ws, q],
    queryFn: () => call(s.$get({ param: { workspaceId: ws }, query: { q } })),
    enabled: !!ws && q.length > 0,
    placeholderData: keepPreviousData,
    // Show what was found last time at once, but always check again: something may have been added since.
    staleTime: 0,
  });
  const groups = useMemo(() => (found.data && q ? toGroups(found.data, today, q) : []), [found.data, today, q]);
  const state: PaletteState = !query.trim()
    ? "idle"
    : !found.data || found.isError
      ? "loading"
      : groups.length
        ? "results"
        : found.isFetching || q !== query.trim().slice(0, 100)
          ? "loading"
          : "none";

  const go = useCallback(
    (href: string) => {
      onClose();
      router.push(href);
    },
    [onClose, router],
  );
  const openHit = (href: string) => {
    const hit = [...groups.flatMap((g) => g.hits), ...recent].find((h) => h.href === href);
    if (hit && ws) {
      const next = [hit, ...recent.filter((r) => !(r.kind === hit.kind && r.id === hit.id))].slice(0, RECENT_MAX);
      try {
        localStorage.setItem(recentKey(ws), JSON.stringify(next.map(({ snippet: _s, ...r }) => r)));
      } catch {}
    }
    go(href);
  };
  const create = async (what: "log" | "task" | "note" | "diary", title?: string) => {
    if (what === "log") {
      onClose();
      openQuickLog();
      return;
    }
    if (what === "diary") return go("/diary");
    if (what === "task") {
      if (!title) return go("/tasks");
      const t = await createTask.mutateAsync({ title: title.slice(0, 200) });
      return go(`/tasks?task=${t.id}`);
    }
    const n = await createNote.mutateAsync(title ? { title: title.slice(0, 200) } : {});
    go(`/notes/${n.id}`);
  };

  return (
    <SearchPalette
      open
      onOpenChange={(o) => !o && onClose()}
      query={query}
      onQueryChange={setQuery}
      state={state}
      groups={groups}
      recent={recent}
      scope={workspace?.name ?? "Gawi"}
      personal={personal}
      canCreate={canEdit}
      onOpen={openHit}
      onCreate={create}
    />
  );
}
