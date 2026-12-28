"use client";
import { DIARY_PROMPTS } from "@gawi/validation";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { Placeholder } from "@tiptap/extensions";
import { EditorContent, type JSONContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  History,
  LoaderCircle,
  Search,
  Shuffle,
  TriangleAlert,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { PersonalOnly } from "@/components/common/personal-only";
import { DiarySkeleton, Lines } from "@/components/common/skeletons";
import { EditorToolbar } from "@/components/editor/editor-toolbar";
import { LINK_OPTIONS, LinkCard, linkifyPlainAddresses, useLinkCard } from "@/components/editor/links";
import { TagInput } from "@/components/editor/tag-input";
import { useWorkspace } from "@/components/shell/workspace-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Attachments } from "@/features/files/attachments";
import { useLockNow } from "@/features/notes/locked/lock-bar";
import { PixelLock } from "@/features/notes/locked/pixel-lock";
import { UnlockCard } from "@/features/notes/locked/unlock-card";
import { fmt } from "@/features/trackers/display";
import { addDaysLocal, num } from "@/lib/format";
import { useShowXp } from "@/lib/preferences";
import { useToday } from "@/lib/use-today";
import { UrlQuery } from "@/lib/use-url-query";
import { cn } from "@/lib/utils";
import {
  type DiaryDay,
  useDiaryDay,
  useDiaryLocked,
  useDiaryMonth,
  useDiarySearch,
  useOnThisDay,
  useSaveDay,
} from "./api";
import { dayLabel, MOOD_COLOR, MOODS, monthCells, monthLabel, moodName, shiftMonth, shortDay } from "./display";

const SAVE_DELAY = 800;
const hrefFor = (day: string, today: string) => (day === today ? "/diary" : `/diary/${day}`);

export function DiaryView({ date }: { date?: string }) {
  const { workspace } = useWorkspace();
  const today = useToday();
  const lock = useDiaryLocked();
  if (workspace && workspace.kind !== "personal") return <PersonalOnly what="Diary entries" />;
  const ws = workspace?.id;
  const day = date ?? today;
  // Fails closed: until the account says whether Diary is locked, nothing of it is fetched or shown.
  if (!ws || !today || !day || !lock.ready) return <DiarySkeleton />;
  if (day > today)
    return (
      <div className="mx-auto grid max-w-md gap-2 py-14 text-center">
        <p className="font-medium">That day hasn't happened yet</p>
        <Link href="/diary" className="text-muted-foreground text-sm underline">
          Go to today
        </Link>
      </div>
    );
  return (
    // Fills the page (data-bleed drops the shell's padding). On a wide screen the day and the side column scroll
    // on their own; narrower, the side column follows the entry.
    <div
      data-bleed
      className="grid w-full grid-cols-[minmax(0,1fr)] lg:h-[calc(100svh-3.5rem)] lg:grid-cols-[minmax(0,1fr)_300px]"
    >
      {lock.locked ? (
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] grid-rows-[auto_1fr] lg:min-h-0" data-testid="diary-day">
          <DayHeader day={day} today={today} />
          <UnlockCard kind="diary" />
        </div>
      ) : (
        <DayPage key={day} ws={ws} day={day} today={today} lockable={lock.on} />
      )}
      <aside
        aria-label="Diary tools"
        className="grid content-start border-t bg-sidebar lg:min-h-0 lg:overflow-y-auto lg:border-t-0 lg:border-l"
      >
        {lock.locked ? (
          <p className="p-4 text-muted-foreground text-sm">The calendar and search show once Diary is unlocked.</p>
        ) : (
          <>
            <MonthPanel ws={ws} day={day} today={today} />
            <SearchPanel ws={ws} today={today} />
            <OnThisDay ws={ws} day={day} today={today} />
          </>
        )}
      </aside>
    </div>
  );
}

function DayPage({ ws, day, today, lockable }: { ws: string; day: string; today: string; lockable: boolean }) {
  const q = useDiaryDay(ws, day);
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] grid-rows-[auto_1fr] lg:min-h-0" data-testid="diary-day">
      <DayHeader day={day} today={today} pill={lockable ? <OpenPill /> : null} />
      <div className="px-4 lg:min-h-0 lg:overflow-y-auto md:px-8">
        <div className="mx-auto w-full max-w-[68ch]">
          {q.isPending ? (
            <div className="grid gap-5 py-6">
              <Lines n={2} />
              <Lines n={5} className="min-h-40" />
            </div>
          ) : q.data ? (
            <Entry ws={ws} data={q.data} today={today} />
          ) : (
            <p className="py-6 text-muted-foreground text-sm">Couldn't load this day.</p>
          )}
        </div>
      </div>
    </div>
  );
}

/** "Open · Lock now" while a locked Diary is open; Lock now locks Diary and every locked note, like the notes bar. */
function OpenPill() {
  const { lockNow, busy } = useLockNow();
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-ok-bg py-0.5 pr-0.5 pl-2 font-medium text-ok text-xs"
      data-testid="diary-open-pill"
    >
      <PixelLock open />
      Open
      <Button
        variant="ghost"
        size="sm"
        className="h-11 rounded-full px-2 text-foreground text-xs sm:h-6"
        onClick={() => void lockNow()}
        disabled={busy}
      >
        Lock now
      </Button>
    </span>
  );
}

/** Previous and next day around the date; the same whether Diary is open or locked. */
function DayHeader({ day, today, pill }: { day: string; today: string; pill?: ReactNode }) {
  const router = useRouter();
  const isToday = day === today;
  return (
    <div className="flex items-center gap-2 border-b px-3 py-2 md:px-5">
      <Button
        variant="ghost"
        size="icon"
        aria-label="Previous day"
        onClick={() => router.push(hrefFor(addDaysLocal(day, -1), today))}
      >
        <ChevronLeft />
      </Button>
      <div className="min-w-0 flex-1 text-center">
        <h1 className="truncate font-semibold tracking-tight">{isToday ? "Today" : dayLabel(day)}</h1>
        {isToday && <p className="text-muted-foreground text-xs">{dayLabel(day)}</p>}
      </div>
      {pill}
      <Button
        variant="ghost"
        size="icon"
        aria-label="Next day"
        disabled={isToday}
        onClick={() => router.push(hrefFor(addDaysLocal(day, 1), today))}
      >
        <ChevronRight />
      </Button>
    </div>
  );
}

function Entry({ ws, data, today }: { ws: string; data: DiaryDay; today: string }) {
  const showXp = useShowXp();
  const day = data.date;
  const isToday = day === today;
  const save = useSaveDay(ws, day);
  const entry = data.entry;
  const [mood, setMood] = useState<number | null>(entry?.mood ?? null);
  const [tags, setTags] = useState<string[]>(entry?.tags ?? []);
  const [prompt, setPrompt] = useState<string | null>(
    entry ? entry.prompt : DIARY_PROMPTS[Number(day.slice(8)) % DIARY_PROMPTS.length]!,
  );
  const [dirty, setDirty] = useState(false);
  // When the last save landed (or the entry's own time on arrival), for "Saved 10:42 PM".
  const [savedAt, setSavedAt] = useState<Date | null>(entry ? new Date(entry.updatedAt) : null);
  // One toast the first time writing saves on this visit, so you know it happens without a button; later saves
  // only update the status. Saving by tapping the status always confirms.
  const announced = useRef(false);

  const pending = useRef<{ content?: JSONContent }>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const promptRef = useRef(prompt);
  promptRef.current = prompt;
  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const patch = pending.current;
    pending.current = {};
    if (!patch.content) return;
    save.mutate(
      { content: patch.content as never, prompt: promptRef.current },
      {
        onSuccess: () => {
          setSavedAt(new Date());
          if (!announced.current) {
            announced.current = true;
            toast.success("Diary saved", { description: "It saves as you write." });
          }
        },
        onSettled: () => setDirty(!!pending.current.content),
      },
    );
  }, [save]);
  // Tapping the status: save what's waiting right away, and always confirm.
  const saveNow = () => {
    announced.current = true;
    const waiting = !!pending.current.content;
    if (!waiting && !save.isError) {
      if (savedAt) toast.success("Diary saved", { description: `Last saved ${clock(savedAt)}.` });
      return;
    }
    if (save.isError && !waiting) {
      pending.current = { content: editor?.getJSON() };
    }
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const patch = pending.current;
    pending.current = {};
    save.mutate(
      { content: patch.content as never, prompt: promptRef.current },
      {
        onSuccess: () => {
          setSavedAt(new Date());
          toast.success("Diary saved");
        },
        onSettled: () => setDirty(!!pending.current.content),
      },
    );
  };
  const flushRef = useRef(flush);
  flushRef.current = flush;
  useEffect(() => () => flushRef.current(), []);
  useEffect(() => {
    const onHide = () => flushRef.current();
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, []);

  const writing = useRef<HTMLDivElement>(null);
  const links = useLinkCard(writing);
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({ heading: { levels: [2, 3] }, link: LINK_OPTIONS }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({ placeholder: "Write as much or as little as you like…" }),
      links.extension,
    ],
    content: (entry?.content as JSONContent | undefined) ?? "",
    // Addresses written before links were detected become links; that is not an edit, so nothing saves.
    onCreate: ({ editor: e }) => linkifyPlainAddresses(e),
    editorProps: { attributes: { class: "note-body min-h-[30svh]", "aria-label": "Diary entry" } },
    onUpdate: ({ editor: e }) => {
      pending.current = { content: e.getJSON() };
      setDirty(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(flush, SAVE_DELAY);
    },
  });

  const state: "saving" | "error" | "saved" | "empty" =
    save.isPending || dirty ? "saving" : save.isError ? "error" : savedAt ? "saved" : "empty";
  const facts = data.facts;
  const hasFacts = facts.trackers.length > 0 || facts.tasksDone > 0 || facts.calories !== null;

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5 pt-5 pb-8 md:pt-6">
      <SaveStatus state={state} savedAt={savedAt} onSave={saveNow} />
      <div className="grid gap-2">
        <span className="font-medium text-muted-foreground text-xs" id="mood-label">
          How was the day?
        </span>
        <ToggleGroup
          type="single"
          variant="outline"
          aria-labelledby="mood-label"
          value={mood ? String(mood) : ""}
          onValueChange={(v) => {
            const next = v ? Number(v) : null;
            setMood(next);
            save.mutate({ mood: next });
          }}
          className="grid w-full grid-cols-5 [&>*]:min-w-0 [&>*]:px-0.5 [&>*]:text-[13px] sm:[&>*]:px-1 sm:[&>*]:text-sm"
        >
          {MOODS.map((m, i) => (
            <ToggleGroupItem
              key={m}
              value={String(i + 1)}
              className="data-[state=on]:font-medium"
              style={mood === i + 1 ? { boxShadow: `inset 0 -2px 0 ${MOOD_COLOR[i + 1]}` } : undefined}
            >
              {m}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>

      {prompt ? (
        <div className="flex items-center gap-2 rounded-md bg-muted/60 px-3 py-2">
          <div className="min-w-0 flex-1">
            <p className="text-muted-foreground text-xs">Prompt, optional</p>
            <p className="text-sm">{prompt}</p>
          </div>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              const i = DIARY_PROMPTS.indexOf(prompt as (typeof DIARY_PROMPTS)[number]);
              setPrompt(DIARY_PROMPTS[(i + 1) % DIARY_PROMPTS.length]!);
            }}
          >
            <Shuffle />
            Shuffle
          </Button>
          <Button
            size="icon"
            variant="ghost"
            aria-label="Hide prompt"
            onClick={() => {
              setPrompt(null);
              if (entry || save.data?.entry) save.mutate({ prompt: null });
            }}
          >
            <X />
          </Button>
        </div>
      ) : null}

      <div className="grid gap-2">
        {editor && (
          <div className="border-b pb-1">
            <EditorToolbar editor={editor} />
          </div>
        )}
        <div ref={writing} className="relative">
          <EditorContent editor={editor} />
          <LinkCard editor={editor} hit={links.hit} onClose={() => links.setHit(null)} canEdit />
        </div>
      </div>

      <TagInput
        tags={tags}
        disabled={false}
        max={10}
        onChange={(t) => {
          setTags(t);
          save.mutate({ tags: t });
        }}
      />

      {/* The day's own entry (saving writes it into this day's cache), never the last save: Entry isn't
          remounted when you move to another day. */}
      {entry ? (
        <Attachments ws={ws} target="diary" id={entry.id} canEdit />
      ) : (
        <p className="text-muted-foreground text-xs">
          Write a line or pick a mood, then you can add photos to this day.
        </p>
      )}

      {hasFacts && (
        <div className="grid gap-1.5">
          <span className="font-medium text-muted-foreground text-xs">From your day</span>
          <div className="flex flex-wrap gap-1.5">
            {facts.trackers.map((t) => (
              <Badge key={t.name} variant="secondary" className="font-normal text-muted-foreground">
                {t.name} {fmt(t, t.value)}
              </Badge>
            ))}
            {facts.calories && (
              <Badge variant="secondary" className="font-normal text-muted-foreground">
                Calories {num(facts.calories.kcal)}
                {facts.calories.goal ? ` of ${num(facts.calories.goal)}` : ""} kcal
              </Badge>
            )}
            {facts.tasksDone > 0 && (
              <Badge variant="secondary" className="font-normal text-muted-foreground">
                {facts.tasksDone} {facts.tasksDone === 1 ? "task" : "tasks"} done
              </Badge>
            )}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t pt-3 text-muted-foreground text-xs">
        <span>
          {isToday
            ? showXp
              ? "Today's entry earns +10 XP"
              : "Today's entry"
            : showXp
              ? "Past days can be edited; they don't earn XP"
              : "Past days can be edited"}
        </span>
      </div>
    </div>
  );
}

function clock(d: Date) {
  return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

// The entry's save state, top of the page so it's always in view. Tap it to save right now.
function SaveStatus({
  state,
  savedAt,
  onSave,
}: {
  state: "saving" | "error" | "saved" | "empty";
  savedAt: Date | null;
  onSave: () => void;
}) {
  if (state === "empty") {
    return <p className="-mb-2 text-muted-foreground text-xs">Saves as you write</p>;
  }
  return (
    <div className="-mb-2 flex">
      <button
        type="button"
        onClick={onSave}
        aria-live="polite"
        title={state === "error" ? "Try saving again" : "Save now"}
        className={cn(
          "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 font-medium text-xs transition-colors active:scale-[0.98]",
          state === "error"
            ? "border-warn/40 bg-warn-bg text-warn hover:bg-warn-bg/70"
            : "border-border text-muted-foreground hover:bg-muted hover:text-foreground",
        )}
      >
        {state === "saving" && (
          <LoaderCircle className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden />
        )}
        {state === "saved" && <Check className="size-3.5 text-ok" aria-hidden />}
        {state === "error" && <TriangleAlert className="size-3.5" aria-hidden />}
        {state === "saving"
          ? "Saving…"
          : state === "error"
            ? "Not saved. Tap to try again"
            : `Saved ${clock(savedAt!)}`}
      </button>
    </div>
  );
}

function MonthPanel({ ws, day, today }: { ws: string; day: string; today: string }) {
  const router = useRouter();
  const [month, setMonth] = useState(day.slice(0, 7));
  useEffect(() => setMonth(day.slice(0, 7)), [day]);
  const q = useDiaryMonth(ws, month);
  const byDate = useMemo(() => new Map((q.data?.days ?? []).map((d) => [d.date, d])), [q.data]);
  const cells = monthCells(month);
  // Leading blanks become a column offset on the first day.
  const lead = cells.filter((c) => !c).length;
  const days = cells.filter((c): c is string => !!c);
  const counts = MOODS.map((_, i) => (q.data?.days ?? []).filter((d) => d.mood === i + 1).length);
  const total = counts.reduce((a, b) => a + b, 0);
  return (
    <section className="grid gap-3 border-b p-4">
      <div className="flex items-center gap-1">
        <h2 className="flex-1 font-medium text-sm">{monthLabel(month)}</h2>
        <Button variant="ghost" size="icon" aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))}>
          <ChevronLeft />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Next month"
          disabled={month >= today.slice(0, 7)}
          onClick={() => setMonth(shiftMonth(month, 1))}
        >
          <ChevronRight />
        </Button>
      </div>
      <fieldset className="grid grid-cols-7 gap-1" aria-label={`${monthLabel(month)} moods`}>
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
          <span key={d} className="text-center text-muted-foreground text-xs" title={d}>
            {d.slice(0, 2)}
          </span>
        ))}
        {days.map((d, i) => {
          const e = byDate.get(d);
          const future = d > today;
          const name = moodName(e?.mood);
          return (
            <button
              key={d}
              type="button"
              disabled={future}
              onClick={() => router.push(hrefFor(d, today))}
              aria-label={`${shortDay(d)}${name ? `, ${name}` : e ? ", written" : ", no entry"}`}
              aria-current={d === day ? "date" : undefined}
              className={cn(
                "grid aspect-square place-items-center rounded-md text-xs tabular-nums transition-colors hover:bg-accent disabled:opacity-30 disabled:hover:bg-transparent",
                !e && !future && "border border-dashed",
                e && "bg-muted",
                d === day && "ring-2 ring-foreground",
              )}
              style={{
                ...(i === 0 ? { gridColumnStart: lead + 1 } : {}),
                ...(e?.mood ? { boxShadow: `inset 0 -3px 0 ${MOOD_COLOR[e.mood]}` } : {}),
              }}
            >
              {Number(d.slice(8))}
            </button>
          );
        })}
      </fieldset>
      <div className="grid gap-1.5 border-t pt-3">
        {total === 0 ? (
          <p className="text-muted-foreground text-xs">No moods logged this month yet.</p>
        ) : (
          [...MOODS.keys()].reverse().map((i) => (
            <div key={MOODS[i]} className="grid grid-cols-[44px_1fr_44px] items-center gap-2 text-xs">
              <span>{MOODS[i]}</span>
              <div
                className="h-1.5 overflow-hidden rounded-full bg-muted"
                role="img"
                aria-label={`${MOODS[i]}: ${counts[i]} days`}
              >
                <div
                  className="h-full rounded-full"
                  style={{ width: `${(counts[i]! / total) * 100}%`, background: MOOD_COLOR[i + 1] }}
                />
              </div>
              <span className="text-right text-muted-foreground tabular-nums">
                {counts[i]} {counts[i] === 1 ? "day" : "days"}
              </span>
            </div>
          ))
        )}
      </div>
    </section>
  );
}

function SearchPanel({ ws, today }: { ws: string; today: string }) {
  const [q, setQ] = useState("");
  const r = useDiarySearch(ws, q.trim());
  return (
    <section className="grid gap-2 border-b p-4">
      <UrlQuery onQuery={setQ} />
      <h2 className="font-medium text-sm">Search your diary</h2>
      <div className="relative">
        <Search className="-translate-y-1/2 pointer-events-none absolute top-1/2 left-2.5 size-4 text-muted-foreground" />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search entries"
          aria-label="Search your diary"
          className="pl-8"
        />
      </div>
      {q.trim() &&
        (r.data && r.data.length === 0 ? (
          <p className="px-1 text-muted-foreground text-xs">Nothing found.</p>
        ) : (
          <ul className="grid gap-0.5">
            {(r.data ?? []).map((e) => (
              <li key={e.date}>
                <EntryLink date={e.date} mood={e.mood} preview={e.preview} today={today} />
              </li>
            ))}
          </ul>
        ))}
    </section>
  );
}

function OnThisDay({ ws, day, today }: { ws: string; day: string; today: string }) {
  const q = useOnThisDay(ws, day);
  if (!q.data?.length) return null;
  return (
    <section className="grid gap-2 border-b p-4">
      <h2 className="flex items-center gap-1.5 font-medium text-sm">
        <History className="size-4 text-muted-foreground" />
        On this day
      </h2>
      <ul className="grid gap-0.5">
        {q.data.map((e) => (
          <li key={e.date}>
            <EntryLink date={e.date} mood={e.mood} preview={e.preview} today={today} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function EntryLink({
  date,
  mood,
  preview,
  today,
}: {
  date: string;
  mood: number | null;
  preview: string;
  today: string;
}) {
  return (
    <Link href={hrefFor(date, today)} className="grid gap-0.5 rounded-md px-2 py-1.5 hover:bg-accent">
      <span className="flex items-center gap-2 text-xs">
        <span className="font-medium">{shortDay(date)}</span>
        {mood && <span className="text-muted-foreground">{moodName(mood)}</span>}
      </span>
      {preview && <span className="line-clamp-2 text-muted-foreground text-xs">{preview}</span>}
    </Link>
  );
}
