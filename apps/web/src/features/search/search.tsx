"use client";
import { formatPesos } from "@gawi/validation";
import { keepPreviousData } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useCallback, useDeferredValue, useEffect, useMemo, useState } from "react";
import { openQuickLog } from "@/components/shell/quick-log";
import { useWorkspace } from "@/components/shell/workspace-context";
import { useDiaryLocked } from "@/features/diary/api";
import { moodName } from "@/features/diary/display";
import { useCreateNote, useLockedDocs, useNotes } from "@/features/notes/api";
import { UnlockSheet } from "@/features/notes/locked/lock-sheet";
import { type TiptapDoc, useNoteLock } from "@/features/notes/locked/lock-store";
import { useCreateTask } from "@/features/tasks/api";
import { dueLabel, time12 } from "@/features/tasks/dates";
import { call, client, type InferResponseType } from "@/lib/client";
import { longDate, num, shortDate } from "@/lib/format";
import { useQuery } from "@/lib/query";
import { RECENT_SEARCH_PREFIX } from "@/lib/sign-out";
import { useToday } from "@/lib/use-today";
import { type LockedHint, type PaletteState, type SearchGroup, type SearchHit, SearchPalette } from "./search-palette";

// Global search: ⌘K (Ctrl K) or the header button opens it anywhere in the app. One request searches tasks,
// calendar, goals, notes, diary, trackers and money in the current workspace; nothing is fetched until the box is open and something is typed.
export const OPEN_SEARCH = "gawi:search";
export const openSearch = () => window.dispatchEvent(new Event(OPEN_SEARCH));

const s = client.api.w[":workspaceId"].search;
type Found = InferResponseType<typeof s.$get, 200>;

const GOAL_STATUS: Record<string, string> = { done: "Done", paused: "Paused", dropped: "Dropped" };

const RECENT_MAX = 5;
const recentKey = (ws: string) => `${RECENT_SEARCH_PREFIX}${ws}`;
/** What a recent row may keep: never the snippet or the lock state, and never a diary day's mood (Diary may lock). */
const forRecent = ({ snippet: _s, lock: _l, onDevice: _d, ...r }: SearchHit): SearchHit =>
  r.kind === "diary" ? { ...r, meta: undefined } : r;
function readRecent(ws: string): SearchHit[] {
  try {
    const v = JSON.parse(localStorage.getItem(recentKey(ws)) ?? "[]");
    // forRecent also cleans rows saved before it existed (a diary row could carry its mood).
    return Array.isArray(v)
      ? v
          .filter((h) => h && typeof h.href === "string" && h.href.startsWith("/"))
          .slice(0, RECENT_MAX)
          .map(forRecent)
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

/** A Tiptap doc's words, one space between blocks. Runs only in the browser, on notes decrypted here. */
function docText(node: TiptapDoc | undefined): string {
  if (!node) return "";
  if (typeof node.text === "string") return node.text;
  return (node.content ?? []).map(docText).join(" ").replace(/\s+/g, " ").trim();
}

/** Every typed word appears in the text (in any order), like the server's search. */
function matchesAll(text: string, q: string): number {
  const hay = text.toLowerCase();
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length || !words.every((w) => hay.includes(w))) return -1;
  return hay.indexOf(words[0]!);
}

/** About 80 characters of text around the first match. */
function snippetAt(text: string, at: number): string {
  const from = Math.max(0, at - 30);
  const cut = text.slice(from, from + 80).trim();
  return `${from > 0 ? "…" : ""}${cut}${from + 80 < text.length ? "…" : ""}`;
}

/** Kinds in the order the groups are shown. */
const ORDER: SearchGroup["kind"][] = ["task", "event", "goal", "note", "diary", "tracker", "money"];

/**
 * "Lock Diary too": "locked" shows a diary hit as its date only; "open" marks it as a locked Diary that is open;
 * undefined when the lock is off (or there's no vault).
 */
type DiaryLock = "locked" | "open" | undefined;

function toGroups(found: Found, today: string, q: string, unlocked: boolean, diaryLock: DiaryLock): SearchGroup[] {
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
    // A locked note has no text on the server, so it can only have matched by title.
    snippet: n.locked ? undefined : n.snippet || undefined,
    meta: shortDate(new Date(n.updatedAt).toLocaleDateString("en-CA")),
    href: `/notes/${n.id}`,
    lock: n.locked ? (unlocked ? "open" : "locked") : undefined,
  }));
  if (note.length) groups.push({ kind: "note", hits: note, total: found.notes.total });
  const diary = (found.diary?.items ?? []).map<SearchHit>((d) => ({
    id: d.date,
    kind: "diary",
    title: longDate(d.date),
    snippet: diaryLock === "locked" ? undefined : d.snippet || undefined,
    meta: diaryLock === "locked" ? undefined : (moodName(d.mood) ?? undefined),
    href: `/diary/${d.date}`,
    lock: diaryLock,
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
  const lock = useNoteLock();
  const diary = useDiaryLocked();
  // Fails closed: while the account is loading, diary hits show as locked.
  const diaryLock: DiaryLock = !diary.ready || diary.locked ? "locked" : diary.on ? "open" : undefined;
  const [unlockOpen, setUnlockOpen] = useState(false);

  // Locked notes (Personal only): their words never reach the server, so they're matched here, and only while open.
  const personalNotes = useNotes(personal && q ? ws : undefined, { sort: "updated" });
  const lockedNotes = useMemo(() => (personalNotes.data ?? []).filter((n) => n.locked), [personalNotes.data]);
  const lockedDocs = useLockedDocs(personal ? ws : undefined, lockedNotes);
  const onDevice = useMemo<SearchHit[]>(() => {
    if (!q || !lock.unlocked) return [];
    return lockedDocs.flatMap(({ note, doc }) => {
      const text = docText(doc);
      const at = text ? matchesAll(text, q) : -1;
      if (at < 0) return [];
      return [
        {
          id: note.id,
          kind: "note" as const,
          title: note.title || "Untitled",
          snippet: snippetAt(text, at),
          meta: shortDate(new Date(note.updatedAt).toLocaleDateString("en-CA")),
          href: `/notes/${note.id}`,
          lock: "open" as const,
          onDevice: true,
        },
      ];
    });
  }, [q, lock.unlocked, lockedDocs]);

  const found = useQuery({
    queryKey: ["search", ws, q],
    queryFn: () => call(s.$get({ param: { workspaceId: ws }, query: { q } })),
    enabled: !!ws && q.length > 0,
    placeholderData: keepPreviousData,
    // Show what was found last time at once, but always check again: something may have been added since.
    staleTime: 0,
  });
  // Recent diary rows follow the same lock as live ones.
  const recentShown = useMemo(
    () => recent.map((h) => (h.kind === "diary" && diaryLock ? { ...h, lock: diaryLock } : h)),
    [recent, diaryLock],
  );
  const groups = useMemo(() => {
    const base = found.data && q ? toGroups(found.data, today, q, lock.unlocked, diaryLock) : [];
    if (!found.data || !onDevice.length) return base;
    // Matches found on this device join the Notes group; a title match on the server becomes the richer row.
    const notes = base.find((g) => g.kind === "note") ?? { kind: "note" as const, hits: [], total: 0 };
    const byId = new Map(onDevice.map((h) => [h.id, h]));
    const merged = notes.hits.map((h) => byId.get(h.id) ?? h);
    const added = onDevice.filter((h) => !notes.hits.some((n) => n.id === h.id));
    const next = { ...notes, hits: [...merged, ...added], total: notes.total + added.length };
    return [...base.filter((g) => g.kind !== "note"), next].sort(
      (a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind),
    );
  }, [found.data, today, q, lock.unlocked, diaryLock, onDevice]);
  const lockedHint: LockedHint | undefined =
    personal && lockedNotes.length > 0
      ? {
          count: lockedNotes.length,
          // Only once every fetch has settled: then a note past the cap or a failed fetch shows as "N of M".
          searched: lockedDocs.every((d) => d.settled) ? lockedDocs.filter((d) => d.doc).length : lockedNotes.length,
          open: lock.unlocked,
          onUnlock: () => setUnlockOpen(true),
        }
      : undefined;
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
        // Never the snippet (a locked note's may be decrypted text), the lock state (it changes) or a diary mood.
        localStorage.setItem(recentKey(ws), JSON.stringify(next.map(forRecent)));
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
    <>
      <SearchPalette
        open
        onOpenChange={(o) => !o && onClose()}
        query={query}
        onQueryChange={setQuery}
        state={state}
        groups={groups}
        recent={recentShown}
        scope={workspace?.name ?? "Gawi"}
        personal={personal}
        canCreate={canEdit}
        lockedHint={lockedHint}
        onOpen={openHit}
        onCreate={create}
      />
      <UnlockSheet
        open={unlockOpen}
        onOpenChange={setUnlockOpen}
        description="Enter your passphrase to search the words inside your locked notes, here on this device."
        onUnlocked={() => setUnlockOpen(false)}
      />
    </>
  );
}
