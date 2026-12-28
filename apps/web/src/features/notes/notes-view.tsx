"use client";
import { ArrowDownUp, ChevronDown, FileText, LayoutTemplate, Lock, Plus, Search, Tags } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useRef, useState } from "react";
import { toast } from "sonner";
import { Empty } from "@/components/common/empty";
import { useWorkspace } from "@/components/shell/workspace-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { UrlQuery } from "@/lib/use-url-query";
import { cn } from "@/lib/utils";
import {
  type NoteSort,
  type NoteSummary,
  useCreateLockedNote,
  useCreateNote,
  useNote,
  useNotes,
  useNoteTags,
} from "./api";
import { relativeTime } from "./display";
import { OpenBar } from "./locked/lock-bar";
import { UnlockSheet } from "./locked/lock-sheet";
import { LockedError, useNoteLock } from "./locked/lock-store";
import { PixelLock } from "./locked/pixel-lock";
import { LockedNotesSetup } from "./locked/setup-dialog";
import { useVault } from "./locked/vault-api";
import { NoteEditor } from "./note-editor";
import { TagManager } from "./tag-manager";
import { TemplateDialog } from "./template-dialog";

const SORTS: { key: NoteSort; label: string }[] = [
  { key: "updated", label: "Last edited" },
  { key: "created", label: "Date created" },
  { key: "title", label: "Title" },
];

export function NotesView({ selectedId }: { selectedId?: string }) {
  const router = useRouter();
  const { workspace } = useWorkspace();
  const ws = workspace?.id;
  const shared = workspace?.kind === "shared";
  // Locked notes are Personal only: the key belongs to one person.
  const personal = workspace?.kind === "personal";
  const { unlocked } = useNoteLock();
  const canEdit = !!workspace && !workspace.role.split(",").every((r) => r.trim() === "viewer");
  const [q, setQ] = useState("");
  const [tag, setTag] = useState<string>("all");
  const [sort, setSort] = useState<NoteSort>("updated");
  const [templates, setTemplates] = useState(false);
  const [manage, setManage] = useState(false);
  const [filter, setFilter] = useState<"all" | "locked">("all");
  const [setupOpen, setSetupOpen] = useState(false);
  const [unlockOpen, setUnlockOpen] = useState(false);
  const notes = useNotes(ws, { q: q.trim() || undefined, tag: tag === "all" ? undefined : tag, sort });
  // The Locked chip counts every locked note, not just the ones a search or tag shows. Without a filter this is the
  // same query as `notes` (same key), so it costs nothing; with one it's usually already cached.
  const everyNote = useNotes(personal ? ws : undefined, { q: undefined, tag: undefined, sort });
  const tags = useNoteTags(ws);
  const note = useNote(ws, selectedId);
  const create = useCreateNote(ws ?? "");
  const createLocked = useCreateLockedNote(ws ?? "");
  const vault = useVault();

  const newNote = (templateId?: "blank" | "meeting" | "recipe" | "trip") =>
    create.mutate(templateId ? { templateId } : {}, {
      onSuccess: (n) => {
        setTemplates(false);
        router.push(`/notes/${n.id}`);
      },
    });

  // After first-time set-up the new note opens when the set-up closes, so its Ready step isn't cut off by the
  // route change (the note is another page).
  const setupOpenRef = useRef(false);
  setupOpenRef.current = setupOpen;
  const openAfterSetup = useRef<string | null>(null);
  const makeLocked = () =>
    createLocked.mutate(undefined, {
      onSuccess: (n) => {
        if (setupOpenRef.current) openAfterSetup.current = n.id;
        else router.push(`/notes/${n.id}`);
        toast("New locked note. It saves encrypted as you type.");
      },
      onError: (e) =>
        toast.error(
          e instanceof LockedError
            ? "Locked notes locked again before the note was made. Unlock them and try again."
            : e.message,
        ),
    });
  /** New locked note: set up locked notes first, or unlock, as needed. */
  const newLockedNote = () => {
    if (vault.isPending) return;
    if (!vault.data) setSetupOpen(true);
    else if (!unlocked) setUnlockOpen(true);
    else makeLocked();
  };

  const all = notes.data ?? [];
  const showLocked = personal && filter === "locked";
  const list = showLocked ? all.filter((n) => n.locked) : all;
  const lockedCount = (everyNote.data ?? all).filter((n) => n.locked).length;
  const pinned = list.filter((n) => n.pinned);
  const rest = list.filter((n) => !n.pinned);
  const filtering = !!q.trim() || tag !== "all";

  const listPane = (
    <div className="grid min-h-0 grid-rows-[auto_1fr] border-r-0 md:border-r">
      <div className="grid gap-2 border-b p-3">
        <div className="flex items-center justify-between gap-2">
          <h1 className="font-semibold text-xl tracking-tight">Notes</h1>
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Manage tags"
              title="Manage tags"
              onClick={() => setManage(true)}
            >
              <Tags />
            </Button>
            {canEdit && (
              <div className="flex">
                <Button size="sm" className="rounded-r-none" onClick={() => newNote()} disabled={create.isPending}>
                  <Plus />
                  New
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      size="sm"
                      className="rounded-l-none border-l border-l-primary-foreground/20 px-2"
                      aria-label="More ways to start a note"
                    >
                      <ChevronDown />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => newNote()}>
                      <FileText />
                      Blank note
                    </DropdownMenuItem>
                    {personal && (
                      <DropdownMenuItem onSelect={newLockedNote} disabled={createLocked.isPending}>
                        <Lock />
                        New locked note
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem onSelect={() => setTemplates(true)}>
                      <LayoutTemplate />
                      From a template…
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            )}
          </div>
        </div>
        <div className="relative">
          <Search className="-translate-y-1/2 pointer-events-none absolute top-1/2 left-2.5 size-4 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search notes"
            aria-label="Search notes"
            className="pl-8"
          />
        </div>
        <div className="flex gap-2">
          <Combobox
            aria-label="Filter by tag"
            className="h-7 min-w-0 flex-1"
            value={tag}
            onChange={setTag}
            searchPlaceholder="Search tags"
            groups={[
              { options: [{ value: "all", label: "All tags" }] },
              { options: (tags.data ?? []).map((t) => ({ value: t.id, label: t.name, hint: String(t.notes) })) },
            ]}
          />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" aria-label="Sort notes">
                <ArrowDownUp />
                {SORTS.find((s) => s.key === sort)?.label}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>Sort by</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={sort} onValueChange={(v) => setSort(v as NoteSort)}>
                {SORTS.map((s) => (
                  <DropdownMenuRadioItem key={s.key} value={s.key}>
                    {s.label}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        {personal && (
          <div className="flex gap-1.5">
            <Chip pressed={filter === "all"} onClick={() => setFilter("all")}>
              All
            </Chip>
            <Chip pressed={filter === "locked"} onClick={() => setFilter("locked")} testId="filter-locked">
              <PixelLock />
              Locked <span className="tabular-nums">{lockedCount}</span>
            </Chip>
          </div>
        )}
        {personal && unlocked && <OpenBar count={lockedCount} />}
      </div>
      <div className="min-h-0 overflow-y-auto p-2">
        {notes.isPending ? (
          <div className="grid gap-2 p-1">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-16 rounded-md" />
            ))}
          </div>
        ) : list.length === 0 && showLocked && !filtering ? (
          <div className="grid justify-items-center gap-2 px-4 py-10 text-center">
            <PixelLock size="lg" />
            <p className="mt-2 font-medium text-sm">No locked notes yet</p>
            <p className="max-w-[32ch] text-muted-foreground text-sm">
              Open a note and choose Lock this note from its menu.
            </p>
          </div>
        ) : list.length === 0 ? (
          <div className="p-2">
            <Empty
              bare
              icon={filtering ? Search : FileText}
              title={filtering ? "No notes match" : shared ? "No shared notes yet" : "No notes yet"}
              action={
                !filtering && canEdit ? (
                  <Button size="sm" variant="outline" onClick={() => newNote()}>
                    <Plus />
                    New note
                  </Button>
                ) : undefined
              }
            >
              {filtering
                ? "Try another word or tag."
                : shared
                  ? "Notes you write here are visible to everyone in this workspace."
                  : "Plans, recipes, lists. Anything you want to keep."}
            </Empty>
          </div>
        ) : (
          <>
            {pinned.length > 0 && (
              <Group label="Pinned" notes={pinned} selectedId={selectedId} shared={shared} unlocked={unlocked} />
            )}
            <Group
              label={pinned.length ? "Notes" : undefined}
              notes={rest}
              selectedId={selectedId}
              shared={shared}
              unlocked={unlocked}
            />
          </>
        )}
      </div>
    </div>
  );

  const editorPane =
    selectedId && ws ? (
      note.isPending ? (
        <div className="grid content-start gap-3 p-6">
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : note.data ? (
        <NoteEditor key={note.data.id} ws={ws} note={note.data} canEdit={canEdit} shared={shared} personal={personal} />
      ) : (
        <div className="grid place-items-center p-6">
          <Empty
            icon={FileText}
            title="Note not found"
            action={
              <Link href="/notes" className="text-sm underline">
                Back to notes
              </Link>
            }
          >
            It may have been deleted, or it belongs to another workspace.
          </Empty>
        </div>
      )
    ) : (
      <div className="hidden place-items-center p-6 text-center md:grid">
        {list.length > 0 && (
          <div className="grid gap-1">
            <p className="font-medium">Pick a note</p>
            <p className="text-muted-foreground text-sm">Or start a new one. Changes save as you type.</p>
          </div>
        )}
      </div>
    );

  return (
    <>
      <UrlQuery onQuery={setQ} />
      {/* Fills the page (data-bleed drops the shell's padding): the list against the sidebar, the note beside it. */}
      <div
        data-bleed
        className={cn(
          "grid w-full grid-cols-[minmax(0,1fr)] overflow-hidden md:h-[calc(100svh-3.5rem)] md:grid-cols-[minmax(260px,300px)_minmax(0,1fr)]",
          // On a phone the open note is its own full screen, over the tab bar, so the keyboard gets the space.
          selectedId && "max-md:fixed max-md:inset-0 max-md:z-30 max-md:bg-background",
        )}
      >
        <div className={cn("grid min-h-0 min-w-0", selectedId && "max-md:hidden")} data-testid="notes-list">
          {listPane}
        </div>
        <div
          className={cn("grid min-h-0 min-w-0 grid-cols-[minmax(0,1fr)]", !selectedId && "max-md:hidden")}
          data-testid="note-pane"
        >
          {editorPane}
        </div>
      </div>
      {ws && (
        <>
          <TemplateDialog open={templates} onOpenChange={setTemplates} pending={create.isPending} onCreate={newNote} />
          <TagManager open={manage} onOpenChange={setManage} ws={ws} tags={tags.data ?? []} canEdit={canEdit} />
          {personal && (
            <>
              {/* Mounted here, outside the note, so it stays open through the unlock its last step does. */}
              <LockedNotesSetup
                open={setupOpen}
                onOpenChange={(o) => {
                  setSetupOpen(o);
                  const id = openAfterSetup.current;
                  openAfterSetup.current = null;
                  if (!o && id) router.push(`/notes/${id}`);
                }}
                onDone={makeLocked}
              />
              <UnlockSheet
                open={unlockOpen}
                onOpenChange={setUnlockOpen}
                description="Enter your passphrase to start a new locked note."
                onUnlocked={() => {
                  setUnlockOpen(false);
                  makeLocked();
                }}
              />
            </>
          )}
        </>
      )}
    </>
  );
}

function Chip({
  pressed,
  onClick,
  testId,
  children,
}: {
  pressed: boolean;
  onClick: () => void;
  testId?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      data-testid={testId}
      className={cn(
        "inline-flex h-11 items-center gap-1.5 rounded-full border px-3 font-medium text-[12.5px] transition-[background-color,transform] active:scale-95 motion-reduce:transition-none sm:h-7",
        "focus-visible:outline-2 focus-visible:outline-ring",
        pressed
          ? "border-primary bg-primary text-primary-foreground"
          : "bg-background text-muted-foreground hover:bg-accent hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

function Group({
  label,
  notes,
  selectedId,
  shared,
  unlocked,
}: {
  label?: string;
  notes: NoteSummary[];
  selectedId?: string;
  shared: boolean;
  unlocked: boolean;
}) {
  if (notes.length === 0) return null;
  return (
    <section className="grid gap-0.5 pb-2">
      {label && <h2 className="px-2 pt-1 pb-1 font-medium text-muted-foreground text-xs">{label}</h2>}
      {notes.map((n) => (
        <Link
          key={n.id}
          href={`/notes/${n.id}`}
          aria-current={n.id === selectedId ? "page" : undefined}
          className="grid gap-1 rounded-md px-2.5 py-2 hover:bg-accent aria-[current=page]:bg-accent"
        >
          <span className="flex min-w-0 items-center gap-1.5 font-medium text-sm">
            {n.locked && (
              <span
                className={unlocked ? "text-ok" : "text-muted-foreground"}
                title={unlocked ? "Locked note, open now" : "Locked note"}
              >
                <PixelLock open={unlocked} />
                <span className="sr-only">{unlocked ? "Locked note, open now: " : "Locked note: "}</span>
              </span>
            )}
            <span className="truncate">{n.title || "Untitled"}</span>
          </span>
          {n.locked ? (
            // The preview would give away the first words, so locked rows say so instead.
            <span className="line-clamp-1 text-muted-foreground/70 text-xs">
              {unlocked ? "Open on this device" : "Locked"}
            </span>
          ) : (
            n.preview && <span className="line-clamp-1 text-muted-foreground text-xs">{n.preview}</span>
          )}
          <span className="flex flex-wrap items-center gap-1.5 text-muted-foreground text-xs">
            <span>
              {relativeTime(n.updatedAt)}
              {shared && n.lastEditedByName ? ` · ${n.lastEditedByName.split(" ")[0]}` : ""}
            </span>
            {n.tags.slice(0, 3).map((t) => (
              <Badge key={t.id} variant="outline" className="h-4 px-1.5 font-normal text-[11px]">
                {t.name}
              </Badge>
            ))}
          </span>
        </Link>
      ))}
    </section>
  );
}
