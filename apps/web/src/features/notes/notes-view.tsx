"use client";
import { ArrowDownUp, ChevronDown, FileText, LayoutTemplate, Plus, Search, Tags } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Empty } from "@/components/common/empty";
import { useWorkspace } from "@/components/shell/workspace-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { UrlQuery } from "@/lib/use-url-query";
import { cn } from "@/lib/utils";
import { type NoteSort, type NoteSummary, useCreateNote, useNote, useNotes, useNoteTags } from "./api";
import { relativeTime } from "./display";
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
  const canEdit = !!workspace && !workspace.role.split(",").every((r) => r.trim() === "viewer");
  const [q, setQ] = useState("");
  const [tag, setTag] = useState<string>("all");
  const [sort, setSort] = useState<NoteSort>("updated");
  const [templates, setTemplates] = useState(false);
  const [manage, setManage] = useState(false);
  const notes = useNotes(ws, { q: q.trim() || undefined, tag: tag === "all" ? undefined : tag, sort });
  const tags = useNoteTags(ws);
  const note = useNote(ws, selectedId);
  const create = useCreateNote(ws ?? "");

  const newNote = (templateId?: "blank" | "meeting" | "recipe" | "trip") =>
    create.mutate(templateId ? { templateId } : {}, {
      onSuccess: (n) => {
        setTemplates(false);
        router.push(`/notes/${n.id}`);
      },
    });

  const list = notes.data ?? [];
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
          <Select value={tag} onValueChange={setTag}>
            <SelectTrigger size="sm" className="min-w-0 flex-1" aria-label="Filter by tag">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All tags</SelectItem>
              {(tags.data ?? []).map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.name} <span className="text-muted-foreground">{t.notes}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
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
      </div>
      <div className="min-h-0 overflow-y-auto p-2">
        {notes.isPending ? (
          <div className="grid gap-2 p-1">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-16 rounded-md" />
            ))}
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
            {pinned.length > 0 && <Group label="Pinned" notes={pinned} selectedId={selectedId} shared={shared} />}
            <Group label={pinned.length ? "Notes" : undefined} notes={rest} selectedId={selectedId} shared={shared} />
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
        <NoteEditor key={note.data.id} ws={ws} note={note.data} canEdit={canEdit} shared={shared} />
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
      <div
        className={cn(
          "mx-auto grid w-full max-w-5xl grid-cols-[minmax(0,1fr)] overflow-hidden md:h-[calc(100svh-8.5rem)] md:grid-cols-[minmax(260px,320px)_minmax(0,1fr)] md:rounded-xl md:border md:bg-card",
          // On a phone the open note is its own full screen, over the tab bar, so the keyboard gets the space.
          selectedId && "max-md:fixed max-md:inset-0 max-md:z-30 max-md:bg-background",
        )}
      >
        <div className={cn("grid min-h-0 min-w-0", selectedId && "max-md:hidden")}>{listPane}</div>
        <div className={cn("grid min-h-0 min-w-0 grid-cols-[minmax(0,1fr)]", !selectedId && "max-md:hidden")}>
          {editorPane}
        </div>
      </div>
      {ws && (
        <>
          <TemplateDialog open={templates} onOpenChange={setTemplates} pending={create.isPending} onCreate={newNote} />
          <TagManager open={manage} onOpenChange={setManage} ws={ws} tags={tags.data ?? []} canEdit={canEdit} />
        </>
      )}
    </>
  );
}

function Group({
  label,
  notes,
  selectedId,
  shared,
}: {
  label?: string;
  notes: NoteSummary[];
  selectedId?: string;
  shared: boolean;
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
          <span className="truncate font-medium text-sm">{n.title || "Untitled"}</span>
          {n.preview && <span className="line-clamp-1 text-muted-foreground text-xs">{n.preview}</span>}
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
