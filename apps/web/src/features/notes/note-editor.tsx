"use client";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { Placeholder } from "@tiptap/extensions";
import { EditorContent, type JSONContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { ArrowLeft, Download, MoreHorizontal, Pin, PinOff, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { EditorToolbar } from "@/components/editor/editor-toolbar";
import { TagInput } from "@/components/editor/tag-input";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Attachments } from "@/features/files/attachments";
import { exportUrl, type Note, useDeleteNote, useUpdateNote } from "./api";
import { editedText } from "./display";

const SAVE_DELAY = 800;

export function NoteEditor({
  ws,
  note,
  canEdit,
  shared,
}: {
  ws: string;
  note: Note;
  canEdit: boolean;
  shared: boolean;
}) {
  const router = useRouter();
  const update = useUpdateNote(ws);
  const del = useDeleteNote(ws);
  const [title, setTitle] = useState(note.title);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [dirty, setDirty] = useState(false);

  // Pending changes are flushed after a pause, when the note changes, and when leaving the page.
  const pending = useRef<{ title?: string; content?: Note["content"] }>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const patch = pending.current;
    pending.current = {};
    if (Object.keys(patch).length === 0) return;
    update.mutate({ id: note.id, ...patch }, { onSettled: () => setDirty(Object.keys(pending.current).length > 0) });
  }, [note.id, update]);
  const queue = useCallback(
    (patch: { title?: string; content?: Note["content"] }) => {
      pending.current = { ...pending.current, ...patch };
      setDirty(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(flush, SAVE_DELAY);
    },
    [flush],
  );
  const flushRef = useRef(flush);
  flushRef.current = flush;
  useEffect(() => () => flushRef.current(), []);
  useEffect(() => {
    const onHide = () => flushRef.current();
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, []);

  const editor = useEditor({
    immediatelyRender: false,
    editable: canEdit,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: { openOnClick: false, autolink: true, protocols: ["http", "https", "mailto"] },
      }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({ placeholder: "Start writing…" }),
    ],
    content: note.content as JSONContent,
    editorProps: { attributes: { class: "note-body", "aria-label": "Note" } },
    onUpdate: ({ editor }) => queue({ content: editor.getJSON() as Note["content"] }),
  });

  const pinned = note.pinned;
  const saving = update.isPending || dirty;

  return (
    <div className="grid min-h-0 min-w-0 grid-cols-[minmax(0,1fr)] grid-rows-[auto_auto_1fr_auto]">
      <div className="flex items-center gap-2 border-b px-3 py-2 md:px-5">
        <Button variant="ghost" size="icon" className="md:hidden" asChild>
          <Link href="/notes" aria-label="Back to notes">
            <ArrowLeft />
          </Link>
        </Button>
        {canEdit && editor ? <EditorToolbar editor={editor} /> : <div className="flex-1" />}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="Note actions">
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {canEdit && (
              <DropdownMenuItem onSelect={() => update.mutate({ id: note.id, pinned: !pinned })}>
                {pinned ? <PinOff /> : <Pin />}
                {pinned ? "Unpin" : "Pin to top"}
              </DropdownMenuItem>
            )}
            <DropdownMenuItem asChild>
              <a href={exportUrl(ws, note.id)} download>
                <Download />
                Export Markdown
              </a>
            </DropdownMenuItem>
            {canEdit && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onSelect={() => setConfirmDelete(true)}>
                  <Trash2 />
                  Delete
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="grid gap-2 px-4 pt-5 md:px-10">
        <input
          value={title}
          readOnly={!canEdit}
          onChange={(e) => {
            setTitle(e.target.value);
            queue({ title: e.target.value });
          }}
          placeholder="Untitled"
          aria-label="Title"
          maxLength={200}
          className="w-full bg-transparent font-semibold text-2xl tracking-tight outline-none placeholder:text-muted-foreground/60"
        />
        <TagInput
          tags={note.tags.map((t) => t.name)}
          disabled={!canEdit}
          onChange={(tags) => update.mutate({ id: note.id, tags })}
        />
      </div>

      <div className="min-h-0 overflow-y-auto px-4 py-4 md:px-10">
        <EditorContent editor={editor} />
        <Attachments ws={ws} target="note" id={note.id} canEdit={canEdit} className="mt-10" />
      </div>

      <div className="flex items-center justify-between border-t px-4 py-2 text-muted-foreground text-xs md:px-10">
        <span aria-live="polite">
          {saving ? "Saving…" : editedText(note.updatedAt, shared ? note.lastEditedByName : null)}
          {!canEdit && " · View only"}
        </span>
        <span>
          {note.words} {note.words === 1 ? "word" : "words"}
        </span>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Delete this note?"
        description={`"${title || "Untitled"}" will be deleted. This can't be undone.`}
        confirmLabel="Delete note"
        onConfirm={() => {
          pending.current = {};
          del.mutate(note.id, { onSuccess: () => router.push("/notes") });
        }}
      />
    </div>
  );
}
