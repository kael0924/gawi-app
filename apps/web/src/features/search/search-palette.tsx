"use client";
// Search everything in the current workspace (⌘K, or the search button in the header). This file is the look:
// what the box shows with no query (recent items, pages, things to create), while it searches, the results grouped
// by kind, and the "nothing matches" state that offers to create it instead.
import { Command as CommandPrimitive } from "cmdk";
import { type ReactNode, useEffect, useState } from "react";
import { GawiIcon, type GawiIconName } from "@/components/brand/gawi-icon";
import { StatusArt } from "@/components/common/status-art";
import { ALL_ITEMS } from "@/components/shell/nav";
import { Button } from "@/components/ui/button";
import { Command, CommandGroup, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { PixelLock } from "@/features/notes/locked/pixel-lock";
import { cn } from "@/lib/utils";

export type SearchKind = "task" | "note" | "diary" | "money" | "event" | "goal" | "tracker";

export type SearchHit = {
  id: string;
  kind: SearchKind;
  title: string;
  /** A line of context under the title (a note's text around the match, a diary day's first words). */
  snippet?: string;
  /** Right-aligned detail: due date, amount, date. */
  meta?: string;
  /** Money in (green) or out. */
  tone?: "in" | "out";
  href: string;
  /** A locked note, or a diary day while "Lock Diary too" is on: shown with the pixel lock, closed or open. */
  lock?: "locked" | "open";
  /** A locked note whose words matched here in the browser (the snippet never came from the server). */
  onDevice?: boolean;
};

/** Locked notes in the space being searched: why words inside them may be missing, and the way to search them. */
/** `searched`: how many locked notes could be opened for this search (fewer than `count` past the cap or on errors). */
export type LockedHint = { count: number; searched: number; open: boolean; onUnlock: () => void };

export type SearchGroup = { kind: SearchKind; hits: SearchHit[]; total: number };

/** `all` is the page that can show every match (it takes ?q=); kinds without one ask for more words instead. */
const KIND: Record<SearchKind, { label: string; icon: GawiIconName; all?: string }> = {
  task: { label: "Tasks", icon: "tasks", all: "/tasks" },
  note: { label: "Notes", icon: "notes", all: "/notes" },
  diary: { label: "Diary", icon: "diary", all: "/diary" },
  money: { label: "Money", icon: "money", all: "/money/transactions" },
  event: { label: "Calendar", icon: "calendar" },
  goal: { label: "Goals", icon: "goals" },
  tracker: { label: "Trackers", icon: "trackers" },
};

/** The typed words, marked in the habit grid's lightest green. */
function Marked({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  if (!q) return <>{text}</>;
  const parts = text.split(new RegExp(`(${q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "ig"));
  return (
    <>
      {parts.map((p, i) =>
        p.toLowerCase() === q.toLowerCase() ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: split pieces of one string; order is the identity
          <mark key={i} className="rounded-[3px] bg-[var(--cell-1)] px-px text-foreground">
            {p}
          </mark>
        ) : (
          p
        ),
      )}
    </>
  );
}

function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-grid h-5 min-w-5 place-items-center rounded border bg-muted px-1 font-sans text-[11px] text-muted-foreground">
      {children}
    </kbd>
  );
}

// The menu adds a checkmark to every row for pickers; search never checks anything, so it is hidden (last svg).
const ROW = "h-11 gap-3 rounded-lg! px-3 max-sm:h-14 [&>svg:last-child]:hidden";

function HitRow({ hit, query, onOpen }: { hit: SearchHit; query: string; onOpen: (href: string) => void }) {
  // On phones a long date would squeeze the title, so it moves under it (amounts stay on the right).
  const metaBelow = !hit.snippet && !hit.tone && !!hit.meta && !hit.lock;
  const second = !!hit.snippet || (!!hit.lock && !(hit.kind === "diary" && hit.lock === "open"));
  return (
    <CommandItem
      value={`${hit.kind}-${hit.id}`}
      onSelect={() => onOpen(hit.href)}
      className={cn(ROW, (second || metaBelow) && "max-sm:h-16", second && "h-14")}
    >
      {hit.lock ? (
        <span className="grid size-4 shrink-0 place-items-center text-muted-foreground">
          <PixelLock open={hit.lock === "open"} />
        </span>
      ) : (
        <GawiIcon name={KIND[hit.kind].icon} className="text-muted-foreground" />
      )}
      <span className="grid min-w-0 flex-1">
        <span className="truncate">
          <Marked text={hit.title} query={query} />
        </span>
        {hit.lock && hit.onDevice ? (
          <span className="truncate text-muted-foreground text-xs">
            {hit.snippet && <Marked text={hit.snippet} query={query} />}
            {hit.snippet && " · "}
            <span className="text-ok">Searched on this device</span>
          </span>
        ) : hit.kind === "diary" && hit.lock === "locked" ? (
          <span className="truncate text-muted-foreground text-xs">Unlock to read</span>
        ) : hit.lock && hit.kind !== "diary" ? (
          <span className="truncate text-muted-foreground text-xs">
            {hit.lock === "open" ? "Locked note, open" : "Locked note · title match"}
          </span>
        ) : (
          hit.snippet && (
            <span className="truncate text-muted-foreground text-xs">
              <Marked text={hit.snippet} query={query} />
            </span>
          )
        )}
        {metaBelow && <span className="truncate text-muted-foreground text-xs sm:hidden">{hit.meta}</span>}
      </span>
      {hit.meta && (
        <span
          className={cn(
            "shrink-0 text-muted-foreground text-xs tabular-nums",
            hit.tone === "in" && "text-ok",
            metaBelow && "max-sm:hidden",
          )}
        >
          {hit.meta}
        </span>
      )}
    </CommandItem>
  );
}

/** Under the results: why a locked note's words may not be found, or that they are searched on this device. */
function LockedNotesHint({ hint }: { hint: LockedHint }) {
  const one = hint.count === 1;
  return (
    <div
      className="mx-1 mt-2 mb-1 flex items-start gap-2.5 rounded-lg bg-muted px-3 py-2.5 text-[13px] text-muted-foreground"
      data-testid="search-locked-hint"
    >
      <span className="mt-1 shrink-0">
        <PixelLock open={hint.open} />
      </span>
      <p>
        {hint.open ? (
          hint.searched < hint.count ? (
            `${hint.searched} of your ${hint.count} locked notes are searched, on this device only. The others are matched by title.`
          ) : one ? (
            "Your locked note is open, so its words are searched too, on this device only."
          ) : (
            `Your ${hint.count} locked notes are open, so their words are searched too, on this device only.`
          )
        ) : (
          <>
            {one
              ? "Words inside your 1 locked note aren't searched, only its title. "
              : `Words inside your ${hint.count} locked notes aren't searched, only their titles. `}
            <button
              type="button"
              onClick={hint.onUnlock}
              className="-my-2 min-h-11 font-medium text-foreground underline underline-offset-4 hover:no-underline focus-visible:outline-2 focus-visible:outline-ring sm:min-h-0 sm:py-0"
            >
              Unlock to search inside them
            </button>
          </>
        )}
      </p>
    </div>
  );
}

export type PaletteState = "idle" | "loading" | "results" | "none";

export function SearchPalette({
  open,
  onOpenChange,
  query,
  onQueryChange,
  state,
  groups,
  recent,
  scope,
  personal,
  canCreate = true,
  lockedHint,
  onOpen,
  onCreate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  query: string;
  onQueryChange: (q: string) => void;
  state: PaletteState;
  groups: SearchGroup[];
  recent: SearchHit[];
  /** The workspace being searched, named in the box so it's clear what's included. */
  scope: string;
  /** Diary, trackers and food exist only in the personal workspace. */
  personal: boolean;
  /** Viewers can look but not add, so the create shortcuts are left out for them. */
  canCreate?: boolean;
  /** Personal space with locked notes: the line under the results. */
  lockedHint?: LockedHint;
  onOpen: (href: string) => void;
  onCreate: (what: "log" | "task" | "note" | "diary", title?: string) => void;
}) {
  const pages = ALL_ITEMS.filter((i) => personal || !i.personalOnly);
  const q = query.trim();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="top-[12vh] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-[640px] max-sm:inset-0 max-sm:top-0 max-sm:left-0 max-sm:h-svh max-sm:max-w-none max-sm:translate-x-0 max-sm:rounded-none max-sm:ring-0"
      >
        <DialogTitle className="sr-only">Search</DialogTitle>
        <DialogDescription className="sr-only">Search tasks, notes, money and more in {scope}.</DialogDescription>
        <Command shouldFilter={false} loop className="rounded-none! p-0 max-sm:h-full">
          <div className="flex h-14 shrink-0 items-center gap-3 border-b px-4">
            <GawiIcon name="search" className="text-muted-foreground" />
            <CommandPrimitive.Input
              value={query}
              onValueChange={onQueryChange}
              placeholder={`Search ${scope}`}
              className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
            />
            {q && (
              <button
                type="button"
                onClick={() => onQueryChange("")}
                className="text-muted-foreground text-sm hover:text-foreground max-sm:hidden"
              >
                Clear
              </button>
            )}
            <Button variant="ghost" size="sm" className="-mr-2 sm:hidden" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
          </div>

          <CommandList className="max-h-[min(460px,62vh)] p-2 max-sm:max-h-none max-sm:flex-1">
            {state === "idle" && (
              <>
                {recent.length > 0 && (
                  <CommandGroup heading="Recent">
                    {recent.map((h) => (
                      <HitRow key={h.id} hit={h} query="" onOpen={onOpen} />
                    ))}
                  </CommandGroup>
                )}
                {canCreate && (
                  <CommandGroup heading="Create">
                    <CommandItem className={ROW} onSelect={() => onCreate("log")}>
                      <GawiIcon name="add" className="text-muted-foreground" />
                      <span className="flex-1">Quick log</span>
                    </CommandItem>
                    <CommandItem className={ROW} onSelect={() => onCreate("task")}>
                      <GawiIcon name="tasks" className="text-muted-foreground" />
                      <span className="flex-1">New task</span>
                    </CommandItem>
                    <CommandItem className={ROW} onSelect={() => onCreate("note")}>
                      <GawiIcon name="notes" className="text-muted-foreground" />
                      <span className="flex-1">New note</span>
                    </CommandItem>
                    {personal && (
                      <CommandItem className={ROW} onSelect={() => onCreate("diary")}>
                        <GawiIcon name="diary" className="text-muted-foreground" />
                        <span className="flex-1">Write today's diary</span>
                      </CommandItem>
                    )}
                  </CommandGroup>
                )}
                <CommandGroup heading="Go to">
                  {pages.map((p) => (
                    <CommandItem key={p.slug} className={ROW} onSelect={() => onOpen(`/${p.slug}`)}>
                      <GawiIcon name={p.icon} className="text-muted-foreground" />
                      <span className="flex-1">{p.label}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              </>
            )}

            {state === "loading" &&
              [0, 1].map((g) => (
                <div key={g} className="grid gap-1 p-1">
                  <Skeleton className="mx-2 my-1.5 h-3 w-16" />
                  {[0, 1, 2].map((r) => (
                    <div key={r} className="flex h-11 items-center gap-3 px-3">
                      <Skeleton className="size-4" />
                      <Skeleton className="h-3.5" style={{ width: `${[58, 42, 50][r]}%` }} />
                      <Skeleton className="ml-auto h-3 w-14" />
                    </div>
                  ))}
                </div>
              ))}

            {state === "results" &&
              groups.map((g) => (
                <CommandGroup key={g.kind} heading={KIND[g.kind].label}>
                  {g.hits.map((h) => (
                    <HitRow key={h.id} hit={h} query={q} onOpen={onOpen} />
                  ))}
                  {g.total > g.hits.length && !KIND[g.kind].all && (
                    <p className="px-3 py-2 pl-10 text-muted-foreground text-xs">
                      {g.hits.length} of {g.total} shown. Add a word to narrow it down.
                    </p>
                  )}
                  {g.total > g.hits.length && KIND[g.kind].all && (
                    <CommandItem
                      className={cn(ROW, "text-muted-foreground")}
                      onSelect={() => onOpen(`${KIND[g.kind].all}?q=${encodeURIComponent(q)}`)}
                    >
                      <span className="size-4" />
                      <span className="flex-1">
                        See all {g.total} in {KIND[g.kind].label}
                      </span>
                    </CommandItem>
                  )}
                </CommandGroup>
              ))}
            {state === "results" && lockedHint && <LockedNotesHint hint={lockedHint} />}

            {state === "none" && (
              <>
                <div className="grid justify-items-center gap-3 px-6 pt-8 pb-6 text-center">
                  <StatusArt kind="empty" className="w-20" />
                  <p className="font-medium">Nothing matches “{q}”.</p>
                  <p className="text-muted-foreground text-sm">
                    {canCreate ? "Check the spelling, or create it now." : "Check the spelling, or try fewer words."}
                  </p>
                </div>
                {lockedHint && <LockedNotesHint hint={lockedHint} />}
                {canCreate && (
                  <CommandGroup heading="Create">
                    <CommandItem className={ROW} onSelect={() => onCreate("task", q)}>
                      <GawiIcon name="tasks" className="text-muted-foreground" />
                      <span className="flex-1 truncate">New task “{q}”</span>
                    </CommandItem>
                    <CommandItem className={ROW} onSelect={() => onCreate("note", q)}>
                      <GawiIcon name="notes" className="text-muted-foreground" />
                      <span className="flex-1 truncate">New note “{q}”</span>
                    </CommandItem>
                  </CommandGroup>
                )}
              </>
            )}
          </CommandList>

          <div className="hidden h-10 shrink-0 items-center gap-4 border-t px-4 text-muted-foreground text-xs sm:flex">
            <span className="flex items-center gap-1.5">
              <Kbd>↑</Kbd>
              <Kbd>↓</Kbd>
              Move
            </span>
            <span className="flex items-center gap-1.5">
              <Kbd>↵</Kbd>
              Open
            </span>
            <span className="flex items-center gap-1.5">
              <Kbd>esc</Kbd>
              Close
            </span>
          </div>
        </Command>
      </DialogContent>
    </Dialog>
  );
}

/** The header's way in: a search field on desktop (with the shortcut), a search button on phones. */
export function SearchTrigger({ onOpen }: { onOpen: () => void }) {
  // ⌘K on Apple keyboards, Ctrl K elsewhere; decided after mount so the server render never guesses.
  const [shortcut, setShortcut] = useState("⌘K");
  useEffect(() => {
    if (!/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)) setShortcut("Ctrl K");
  }, []);
  return (
    <>
      <button
        type="button"
        onClick={onOpen}
        aria-keyshortcuts="Meta+K Control+K"
        className="hidden h-8 w-44 items-center gap-2 rounded-md border bg-muted/40 px-2.5 text-muted-foreground text-sm transition-colors hover:bg-accent hover:text-foreground md:flex lg:w-60"
      >
        <GawiIcon name="search" />
        <span className="flex-1 text-left">Search</span>
        <Kbd>{shortcut}</Kbd>
      </button>
      <Button variant="ghost" size="icon" className="size-8 md:hidden" onClick={onOpen} aria-label="Search">
        <GawiIcon name="search" />
      </Button>
    </>
  );
}
