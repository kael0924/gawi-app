"use client";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { Placeholder } from "@tiptap/extensions";
import { type Editor, EditorContent, type JSONContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import {
  ArrowLeft,
  Bold,
  Code,
  Download,
  Heading2,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  MoreHorizontal,
  Pin,
  PinOff,
  Quote,
  Strikethrough,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Separator } from "@/components/ui/separator";
import { Toggle } from "@/components/ui/toggle";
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
        {canEdit && editor ? <Toolbar editor={editor} /> : <div className="flex-1" />}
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

function Toolbar({ editor }: { editor: Editor }) {
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      strike: e.isActive("strike"),
      code: e.isActive("code"),
      h2: e.isActive("heading", { level: 2 }),
      bullet: e.isActive("bulletList"),
      ordered: e.isActive("orderedList"),
      task: e.isActive("taskList"),
      quote: e.isActive("blockquote"),
      link: e.isActive("link"),
    }),
  });
  const chain = () => editor.chain().focus();
  const item = (pressed: boolean, label: string, Icon: typeof Bold, run: () => void) => (
    <Toggle
      size="sm"
      pressed={pressed}
      onPressedChange={run}
      // Keep focus (and the cursor) in the editor so typing continues with the new format.
      onMouseDown={(e) => e.preventDefault()}
      aria-label={label}
      title={label}
    >
      <Icon />
    </Toggle>
  );
  return (
    <div role="toolbar" aria-label="Formatting" className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto">
      {item(s.bold, "Bold", Bold, () => chain().toggleBold().run())}
      {item(s.italic, "Italic", Italic, () => chain().toggleItalic().run())}
      {item(s.strike, "Strikethrough", Strikethrough, () => chain().toggleStrike().run())}
      {item(s.code, "Code", Code, () => chain().toggleCode().run())}
      <Separator orientation="vertical" className="mx-1 h-5" />
      {item(s.h2, "Heading", Heading2, () => chain().toggleHeading({ level: 2 }).run())}
      {item(s.bullet, "Bulleted list", List, () => chain().toggleBulletList().run())}
      {item(s.ordered, "Numbered list", ListOrdered, () => chain().toggleOrderedList().run())}
      {item(s.task, "Checklist", ListChecks, () => chain().toggleTaskList().run())}
      {item(s.quote, "Quote", Quote, () => chain().toggleBlockquote().run())}
      <LinkButton editor={editor} active={s.link} />
    </div>
  );
}

function LinkButton({ editor, active }: { editor: Editor; active: boolean }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const apply = () => {
    const href = url.trim();
    const chain = editor.chain().focus().extendMarkRange("link");
    if (!href) chain.unsetLink().run();
    else chain.setLink({ href: /^(https?:|mailto:)/i.test(href) ? href : `https://${href}` }).run();
    setOpen(false);
  };
  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) setUrl((editor.getAttributes("link").href as string | undefined) ?? "");
      }}
    >
      <PopoverTrigger asChild>
        <Toggle size="sm" pressed={active} aria-label="Link" title="Link">
          <Link2 />
        </Toggle>
      </PopoverTrigger>
      <PopoverContent className="grid w-72 gap-2" align="start">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            apply();
          }}
        >
          <Input
            autoFocus
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://example.com"
            aria-label="Link address"
          />
          <Button type="submit" size="sm">
            {url.trim() ? "Save" : "Remove"}
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}

function TagInput({
  tags,
  disabled,
  onChange,
}: {
  tags: string[];
  disabled: boolean;
  onChange: (tags: string[]) => void;
}) {
  const [draft, setDraft] = useState("");
  const add = () => {
    const name = draft.trim().replace(/^#/, "").slice(0, 30);
    setDraft("");
    if (!name || tags.some((t) => t.toLowerCase() === name.toLowerCase()) || tags.length >= 20) return;
    onChange([...tags, name]);
  };
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {tags.map((t) => (
        <Badge key={t} variant="secondary" className="gap-1 font-normal">
          {t}
          {!disabled && (
            <button
              type="button"
              aria-label={`Remove tag ${t}`}
              onClick={() => onChange(tags.filter((x) => x !== t))}
              className="-mr-1 rounded-sm opacity-60 hover:opacity-100"
            >
              <X className="size-3" />
            </button>
          )}
        </Badge>
      ))}
      {!disabled && (
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              add();
            } else if (e.key === "Backspace" && !draft && tags.length) onChange(tags.slice(0, -1));
          }}
          onBlur={add}
          placeholder={tags.length ? "Add tag" : "Add a tag"}
          aria-label="Add tag"
          className="h-6 w-24 bg-transparent text-muted-foreground text-sm outline-none placeholder:text-muted-foreground/60"
        />
      )}
    </div>
  );
}
