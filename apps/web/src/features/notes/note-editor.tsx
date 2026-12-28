"use client";
import type { NoteUpdate } from "@gawi/validation";
import { useQueryClient } from "@tanstack/react-query";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { Placeholder } from "@tiptap/extensions";
import { type Editor, EditorContent, type JSONContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { ArrowLeft, Download, Lock, LockOpen, MoreHorizontal, Pin, PinOff, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { EditorToolbar } from "@/components/editor/editor-toolbar";
import { LINK_OPTIONS, LinkCard, linkifyPlainAddresses, useLinkCard } from "@/components/editor/links";
import { TagInput } from "@/components/editor/tag-input";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Attachments } from "@/features/files/attachments";
import { ApiError } from "@/lib/api";
import {
  exportUrl,
  fetchFreshNote,
  type Note,
  patchNote,
  useCreateLockedNote,
  useCreateNote,
  useDeleteNote,
  usePlainNote,
  useUnlockNote,
  useUpdateNote,
} from "./api";
import { editedText } from "./display";
import { ConflictBar } from "./locked/conflict-bar";
import { CopyLineButton, copyAndClear, FloatingCopy, useClipboardLeft, useCopyLine } from "./locked/copy-line";
import { ExportSheet, UnlockToExport } from "./locked/export-sheet";
import { LockBar } from "./locked/lock-bar";
import { LockFlow, RemoveLockSheet, UnlockFirst } from "./locked/lock-sheet";
import { KeptAsCopyError, LockedError, type TiptapDoc, useNoteLock } from "./locked/lock-store";
import { Warn } from "./locked/parts";
import { PixelLock } from "./locked/pixel-lock";
import { UnlockCard } from "./locked/unlock-card";

const SAVE_DELAY = 800;
/** Sealed size (base64 characters) past which the locked editor warns; the server refuses past 450,000. */
const LONG_CIPHER = 400_000;
/** Browsers cap keepalive request bodies at 64 KB; bigger page-hide saves go without it. */
const KEEPALIVE_MAX = 60_000;
const EMPTY_DOC: JSONContent = { type: "doc", content: [{ type: "paragraph" }] };

/** The server's updatedAt from a 409, or undefined for any other error. */
const conflictAt = (e: unknown) =>
  e instanceof ApiError && e.status === 409 && e.body.updatedAt ? String(e.body.updatedAt) : undefined;

const countWords = (text: string) => (text.match(/\S+/g) ?? []).length;

type Props = { ws: string; note: Note; canEdit: boolean; shared: boolean; personal: boolean };

/**
 * A note. A locked note shows the unlock card while locked notes are locked; once they're open it is the normal
 * editor, saving encrypted. The two are separate components, so locking destroys the editor and its text.
 */
export function NoteEditor(props: Props) {
  const { unlocked } = useNoteLock();
  if (props.note.locked && !unlocked) return <LockedCover {...props} />;
  return <EditorView {...props} />;
}

/** A locked note while locked: its title and tags, the unlock card, and a menu that explains what needs unlocking. */
function LockedCover({ ws, note, canEdit, personal }: Props) {
  const update = useUpdateNote(ws);
  const [exportOpen, setExportOpen] = useState(false);
  const [removeOpen, setRemoveOpen] = useState(false);
  return (
    <div className="grid min-h-0 min-w-0 grid-cols-[minmax(0,1fr)] grid-rows-[auto_1fr]">
      <div className="flex items-center gap-2 border-b px-3 py-2 md:px-5">
        <BackButton />
        <div className="flex-1" />
        <NoteMenu
          ws={ws}
          note={note}
          title={note.title}
          canEdit={canEdit}
          personal={personal}
          onPin={() => update.mutate({ id: note.id, pinned: !note.pinned })}
          onRemoveLock={() => setRemoveOpen(true)}
          onExport={() => setExportOpen(true)}
        />
      </div>
      <div className="grid min-h-0 overflow-y-auto">
        <UnlockCard noteTitle={note.title} tags={note.tags.map((t) => t.name)} />
      </div>
      <UnlockToExport open={exportOpen} onOpenChange={setExportOpen} />
      <UnlockFirst open={removeOpen} onOpenChange={setRemoveOpen} />
    </div>
  );
}

function BackButton() {
  return (
    <Button variant="ghost" size="icon" className="md:hidden" asChild>
      <Link href="/notes" aria-label="Back to notes">
        <ArrowLeft />
      </Link>
    </Button>
  );
}

type Pending = { title?: string; content?: true };

function EditorView({ ws, note, canEdit, shared, personal }: Props) {
  const qc = useQueryClient();
  const { seal, open, registerFlush } = useNoteLock();
  const update = useUpdateNote(ws);
  const unlockNote = useUnlockNote(ws);
  const createLocked = useCreateLockedNote(ws);
  const createLockedRef = useRef(createLocked.mutateAsync);
  createLockedRef.current = createLocked.mutateAsync;
  const createPlain = useCreateNote(ws);
  const createPlainRef = useRef(createPlain.mutateAsync);
  createPlainRef.current = createPlain.mutateAsync;
  const titleRef = useRef(note.title);
  // A locked note's editor only becomes editable once its text is decrypted, so an empty doc is never saved over it.
  const [seeded, setSeeded] = useState(!note.locked);
  const seededRef = useRef(seeded);
  seededRef.current = seeded;
  // Decrypted once to seed the editor; after that the editor holds the newest text, so saves don't decrypt again.
  const plain = usePlainNote(ws, note, !seeded);
  const locked = note.locked;
  const lockedRef = useRef(locked);
  lockedRef.current = locked;

  const [title, setTitle] = useState(note.title);
  titleRef.current = title;
  const [dirty, setDirty] = useState(false);
  const [sealing, setSealing] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [tooLong, setTooLong] = useState(false);
  const [words, setWords] = useState(0);
  /** The server's updatedAt after a conflicting save; saving pauses while the conflict bar shows. */
  const [conflict, setConflict] = useState<string | null>(null);
  const conflictRef = useRef(conflict);
  conflictRef.current = conflict;
  const [resolving, setResolving] = useState(false);
  const [lockOpen, setLockOpen] = useState(false);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  /** The writing column: the copy-line button, its flash and the link card are placed inside it. */
  const scroll = useRef<HTMLDivElement>(null);
  const links = useLinkCard(scroll);
  const editorRef = useRef<Editor | null>(null);

  // The updatedAt this device last saw; sent with every locked-note PATCH, and with Lock and Remove lock, so a stale
  // one is refused, not merged. Moved only by this device's own saves (took, savePlain), Load the newer version,
  // Remove lock and the note becoming locked; never by a refetch, which would hide a change made somewhere else.
  const base = useRef(note.updatedAt);
  /** Plain saves can answer out of order: the base only ever moves forward (ISO strings sort by time). */
  const bump = useCallback((at: string) => {
    if (at > base.current) base.current = at;
  }, []);
  const lockedNow = note.locked;
  const latestUpdatedAt = useRef(note.updatedAt);
  latestUpdatedAt.current = note.updatedAt;
  useEffect(() => {
    if (lockedNow) base.current = latestUpdatedAt.current;
  }, [lockedNow]);

  // Pending changes are flushed after a pause, when the note changes, when locking and when leaving the page.
  // For a locked note `content` is only a flag: the doc is read from the editor and sealed at flush time.
  const pending = useRef<Pending>({});
  /** Set when the edits were kept as a new note during the current lock flush. */
  const keptCopy = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearTimer = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);
  /** Every plain PATCH this editor sends; Lock waits for all of them so it carries the newest updatedAt. */
  const plainInFlight = useRef<Promise<unknown>>(Promise.resolve());
  /** What Lock took out of `pending`, given back if the lock doesn't happen. */
  const lockSnap = useRef<Pending>({});
  // Locked saves run one at a time, so each one carries the updatedAt the previous one returned.
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const enqueue = useCallback(<T,>(job: () => Promise<T>): Promise<T> => {
    const next = chain.current.then(job, job);
    chain.current = next.catch(() => {});
    return next;
  }, []);

  /** Saves the server's answer to a locked-note PATCH without touching the editor. */
  const took = useCallback(
    (saved: Note) => {
      base.current = saved.updatedAt;
      qc.setQueryData<Note>(["note", ws, saved.id], (old) => (old ? { ...saved, content: old.content } : saved));
      qc.invalidateQueries({ queryKey: ["notes", ws] });
      qc.invalidateQueries({ queryKey: ["note-tags", ws] });
    },
    [qc, ws],
  );

  /**
   * One PATCH for a locked note (pin, tags), in the queue. Title, pin and tags change updatedAt too, so each one
   * carries the last updatedAt seen: a change made somewhere else is noticed (409) instead of being skipped over.
   */
  const sendLocked = useCallback(
    (json: NoteUpdate) =>
      enqueue(async () => {
        try {
          took(await patchNote(ws, note.id, { ...json, expectedUpdatedAt: base.current }));
        } catch (e) {
          const at = conflictAt(e);
          if (at) {
            setConflict(at);
            conflictRef.current = at;
          } else toast.error(`Couldn't save: ${e instanceof Error ? e.message : "try again"}`);
        }
      }),
    [enqueue, took, ws, note.id],
  );

  /**
   * While the conflict bar shows, edits can't be saved over the note. When the note is about to go away (a lock,
   * leaving it), they are kept as a new locked note instead, so nothing typed here is lost. True when kept.
   */
  const rescueAsCopy = useCallback(async (): Promise<boolean> => {
    const snap = pending.current;
    if (!snap.content && snap.title === undefined) return true;
    const doc = editorRef.current?.getJSON();
    if (!doc || !seededRef.current) return false;
    const name = `${(titleRef.current || "Untitled").slice(0, 170)} (copy from this device)`;
    try {
      await createLockedRef.current({ doc, title: name });
      keptCopy.current = true;
      if (pending.current === snap) pending.current = {};
      toast(`Your changes were kept as a new note, "${name}".`);
      return true;
    } catch {
      return false;
    }
  }, []);

  /**
   * Saves what's pending, encrypted. True when nothing is left unsaved. `leaving` (a lock or unmount): during a
   * conflict, keep the edits as a copy rather than skipping them.
   */
  const flushLocked = useCallback(
    (keepalive = false, leaving = false) =>
      enqueue(async (): Promise<boolean> => {
        if (conflictRef.current) return leaving ? rescueAsCopy() : false;
        const snap = pending.current;
        if (snap.title === undefined && !snap.content) return true;
        clearTimer();
        // Every locked-note PATCH carries the last updatedAt seen, title-only ones too.
        const json: NoteUpdate = { expectedUpdatedAt: base.current };
        if (snap.title !== undefined) json.title = snap.title;
        setSealing(true);
        try {
          if (snap.content) {
            const doc = editorRef.current?.getJSON();
            if (!doc || !seededRef.current) return false;
            // Sealing can throw LockedError (the auto-lock is due): pending stays, and the lock's flush saves it.
            const sealed = await seal(doc, note.id);
            setTooLong(sealed.cipher.length > LONG_CIPHER);
            Object.assign(json, sealed);
          }
          // Cleared only once sealed; edits typed meanwhile made a new pending object and stay queued.
          if (pending.current === snap) pending.current = {};
          try {
            const size = (json.cipher?.length ?? 0) + (json.title?.length ?? 0);
            took(await patchNote(ws, note.id, json, keepalive && size < KEEPALIVE_MAX));
            setSaveFailed(false);
            return true;
          } catch (e) {
            pending.current = { ...snap, ...pending.current };
            const at = conflictAt(e);
            if (at) {
              setConflict(at);
              conflictRef.current = at;
              return leaving ? rescueAsCopy() : false;
            }
            setSaveFailed(true);
            toast.error(`Couldn't save: ${e instanceof Error ? e.message : "try again"}`);
            return false;
          }
        } catch (e) {
          if (!(e instanceof LockedError)) {
            setSaveFailed(true);
            toast.error("Couldn't encrypt your changes. They are still on this screen.");
          }
          return false;
        } finally {
          setSealing(false);
          const p = pending.current;
          setDirty(p.title !== undefined || !!p.content);
        }
      }),
    [enqueue, seal, took, ws, note.id, clearTimer, rescueAsCopy],
  );

  /**
   * One plain PATCH (text, title, pin, tags), one at a time; Lock waits for all of them. Only a save that put this
   * screen's text on the server may move the base: one carrying the text, or a title/pin/tags change checked against
   * the base. If that check fails (the text changed somewhere else), the change is sent again unchecked, as plain
   * notes always were, and the base stays put, so a later Lock is still refused instead of sealing the old text.
   */
  const savePlain = useCallback(
    /** `quiet`: the caller shows its own message on failure (Lock does). */
    (json: NoteUpdate, quiet = false) => {
      const run = async (): Promise<Note> => {
        if (json.content !== undefined) {
          const saved = await update.mutateAsync({ id: note.id, ...json });
          bump(saved.updatedAt);
          return saved;
        }
        try {
          const saved = await patchNote(ws, note.id, { ...json, expectedUpdatedAt: base.current });
          took(saved);
          return saved;
        } catch (e) {
          if (!conflictAt(e)) {
            if (!quiet) toast.error(`Couldn't save: ${e instanceof Error ? e.message : "try again"}`);
            throw e;
          }
          return update.mutateAsync({ id: note.id, ...json });
        }
      };
      const p = plainInFlight.current.then(run);
      plainInFlight.current = p.catch(() => {});
      return p;
    },
    [ws, note.id, update, bump, took],
  );

  /**
   * Leaving a plain note during a conflict keeps the edits as a new note. The change made somewhere else may have
   * been a lock: then the copy is only ever made locked (sealed on this device), and never sent as plain text. If
   * that can't be checked (offline) or locked notes are locked here, nothing is sent and a message says so.
   */
  const keepPlainCopy = useCallback(
    async (doc: JSONContent) => {
      const name = `${(titleRef.current || "Untitled").slice(0, 170)} (copy from this device)`;
      const kept = () => toast(`Your changes were kept as a new note, "${name}".`);
      let nowLocked = qc.getQueryData<Note>(["note", ws, note.id])?.locked === true;
      if (!nowLocked) {
        try {
          nowLocked = (await fetchFreshNote(qc, ws, note.id)).locked;
        } catch (e) {
          // A deleted note has no lock to respect; anything else (offline, server error) can't be checked.
          if (!(e instanceof ApiError && e.status === 404)) {
            toast.error("Couldn't check this note with Gawi, so the changes you made here weren't kept.");
            return;
          }
        }
      }
      if (nowLocked) {
        try {
          await createLockedRef.current({ doc, title: name });
          kept();
        } catch (e) {
          toast.error(
            e instanceof LockedError
              ? "This note was locked on another device. Locked notes are locked here, so the changes you made couldn't be kept."
              : "This note was locked on another device, and the changes you made here couldn't be kept.",
          );
        }
        return;
      }
      try {
        await createPlainRef.current({ title: name, content: doc as NoteUpdate["content"] });
        kept();
      } catch {}
    },
    [qc, ws, note.id],
  );

  /**
   * While the conflict bar shows (a Lock was refused because the note changed somewhere else), plain saves pause
   * too: they would write this screen's older text over the newer one. Leaving the note then keeps the edits as a
   * new note instead, so nothing typed here is lost.
   */
  const flushPlain = useCallback(
    (leaving = false) => {
      clearTimer();
      const patch = pending.current;
      if (patch.title === undefined && !patch.content) return;
      if (conflictRef.current) {
        if (!leaving) return;
        pending.current = {};
        const doc = editorRef.current?.getJSON();
        if (doc) void keepPlainCopy(doc);
        return;
      }
      pending.current = {};
      const json: NoteUpdate = {};
      if (patch.title !== undefined) json.title = patch.title;
      if (patch.content) json.content = editorRef.current?.getJSON() as NoteUpdate["content"];
      savePlain(json)
        .catch(() => {})
        .finally(() => {
          const left = pending.current;
          setDirty(left.title !== undefined || !!left.content);
        });
    },
    [clearTimer, savePlain, keepPlainCopy],
  );

  const flush = useCallback(
    (keepalive = false, leaving = false): Promise<boolean> =>
      lockedRef.current
        ? flushLocked(keepalive, leaving)
        : Promise.resolve().then(() => {
            flushPlain(leaving);
            return true;
          }),
    [flushLocked, flushPlain],
  );
  const flushRef = useRef(flush);
  flushRef.current = flush;

  const queue = useCallback(
    (patch: Pending) => {
      pending.current = { ...pending.current, ...patch };
      setDirty(true);
      clearTimer();
      timer.current = setTimeout(() => void flushRef.current(), SAVE_DELAY);
    },
    [clearTimer],
  );

  // On unmount (another note, or locked notes locking) and on page hide. A lock has already flushed through the
  // lock store, so a LockedError here just means there's nothing left that may be saved.
  useEffect(
    () => () => {
      flushRef.current(false, true).catch(() => {});
    },
    [],
  );
  useEffect(() => {
    const onHide = () => {
      flushRef.current(true).catch(() => {});
    };
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, []);
  // Edits typed while the conflict bar shows aren't saved until a version is chosen: ask before the tab goes.
  const unsavedDuringConflict = Boolean(conflict) && dirty;
  useEffect(() => {
    if (!unsavedDuringConflict) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [unsavedDuringConflict]);
  // The lock store runs this before it drops the key: whatever is pending is sealed and saved first.
  // It throws when something pending couldn't be saved, so the lock doesn't claim "saved first".
  useEffect(
    () =>
      registerFlush(async () => {
        // Locking doesn't touch a plain note: just start its pending save (sign-out waits for this hook).
        if (!lockedRef.current) {
          flushRef.current().catch(() => {});
          return;
        }
        keptCopy.current = false;
        if (!(await flushRef.current(false, true))) throw new Error("Some changes weren't saved");
        if (keptCopy.current) throw new KeptAsCopyError();
      }),
    [registerFlush],
  );

  const editor = useEditor({
    immediatelyRender: false,
    editable: canEdit && seeded,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: LINK_OPTIONS,
      }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({ placeholder: "Start writing…" }),
      links.extension,
    ],
    content: note.locked ? EMPTY_DOC : (note.content as JSONContent),
    editorProps: { attributes: { class: "note-body", "aria-label": "Note" } },
    onCreate: ({ editor }) => {
      // A locked note starts empty; its text is linked once it has been decrypted (below).
      if (!note.locked) linkifyPlainAddresses(editor);
      setWords(countWords(editor.getText()));
    },
    onUpdate: ({ editor }) => {
      if (!seededRef.current) return;
      setWords(countWords(editor.getText()));
      queue({ content: true });
    },
  });
  editorRef.current = editor;

  // Seed a locked note's editor once with its decrypted text. Later decrypts (the key changes with every save)
  // are ignored: the editor already holds the newest text.
  useEffect(() => {
    if (seeded || !editor || !plain.data) return;
    editor.commands.setContent(plain.data, { emitUpdate: false });
    linkifyPlainAddresses(editor);
    setWords(countWords(editor.getText()));
    setSeeded(true);
  }, [seeded, editor, plain.data]);
  useEffect(() => {
    // No update event: becoming editable is not an edit, and would otherwise save the note just for opening it.
    editor?.setEditable(canEdit && seeded, false);
  }, [editor, canEdit, seeded]);

  const line = useCopyLine(editor, scroll);
  const clipLeft = useClipboardLeft();

  /**
   * Lock this note: drop the pending plain save (the text is sealed instead), save a pending title, wait for every
   * plain save in flight, then hand over the doc and the updatedAt this device last saw. A failed title save stops
   * the lock (the error is shown and the edits go back to pending).
   */
  const prepareLock = async (): Promise<{ doc: TiptapDoc; expectedUpdatedAt: string } | null> => {
    clearTimer();
    const snap = pending.current;
    lockSnap.current = snap;
    pending.current = {};
    // Quiet: a failed title save stops the lock, and the lock flow shows the one message.
    if (snap.title !== undefined) await savePlain({ title: snap.title }, true);
    await plainInFlight.current;
    const doc = editorRef.current?.getJSON();
    return doc ? { doc, expectedUpdatedAt: base.current } : null;
  };

  /** The lock didn't happen: a 409 shows the conflict bar; otherwise the edits go back to autosave. */
  const lockFailed = (e: unknown) => {
    const snap = lockSnap.current;
    lockSnap.current = {};
    pending.current = { ...snap, ...pending.current };
    const at = conflictAt(e);
    if (at) {
      setConflict(at);
      conflictRef.current = at;
    }
    const p = pending.current;
    if (p.title !== undefined || p.content) queue({});
  };

  /** Remove lock: save what's pending (encrypted), then send the current text back as a plain note. */
  const removeLock = async () => {
    const stale = "This note changed somewhere else. Choose a version first.";
    await flushLocked();
    if (conflictRef.current) throw new Error(stale);
    await enqueue(async () => {
      // Never unlock an old copy: if the note was saved somewhere else since, show the conflict bar instead.
      await qc.refetchQueries({ queryKey: ["note", ws, note.id], exact: true });
      const fresh = qc.getQueryData<Note>(["note", ws, note.id]);
      if (fresh && fresh.updatedAt !== base.current) {
        setConflict(fresh.updatedAt);
        conflictRef.current = fresh.updatedAt;
        throw new Error(stale);
      }
      const doc = editorRef.current?.getJSON();
      if (!doc || !seededRef.current) throw new Error("The note isn't open yet. Try again.");
      try {
        const saved = await unlockNote.mutateAsync({ id: note.id, content: doc, expectedUpdatedAt: base.current });
        base.current = saved.updatedAt;
      } catch (e) {
        const at = conflictAt(e);
        if (!at) throw e;
        setConflict(at);
        conflictRef.current = at;
        throw new Error(stale);
      }
    });
  };

  async function loadNewer() {
    setResolving(true);
    try {
      clearTimer();
      pending.current = {};
      await qc.refetchQueries({ queryKey: ["note", ws, note.id], exact: true });
      const fresh = qc.getQueryData<Note>(["note", ws, note.id]);
      if (!fresh) throw new Error("This note was deleted.");
      const doc =
        fresh.locked && fresh.cipher && fresh.iv
          ? await open({ cipher: fresh.cipher, iv: fresh.iv }, fresh.id, fresh.keyVersion ?? 1)
          : (fresh.content as JSONContent);
      editorRef.current?.commands.setContent(doc, { emitUpdate: false });
      linkifyPlainAddresses(editorRef.current);
      if (editorRef.current) setWords(countWords(editorRef.current.getText()));
      setTitle(fresh.title);
      base.current = fresh.updatedAt;
      setConflict(null);
      setDirty(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't load the newer version.");
    } finally {
      setResolving(false);
    }
  }

  function keepMine() {
    if (!conflict) return;
    base.current = conflict;
    pending.current = { ...pending.current, title, content: true };
    setConflict(null);
    conflictRef.current = null;
    // flush, not flushLocked: the bar also shows on a plain note whose Lock was refused.
    void flush();
  }

  const pinned = note.pinned;
  const saving = sealing || update.isPending || dirty;
  const decryptFailed = locked && !seeded && plain.isError && !(plain.error instanceof LockedError);

  return (
    <div className="grid min-h-0 min-w-0 grid-cols-[minmax(0,1fr)] grid-rows-[auto_1fr_auto]">
      <div className="flex items-center gap-2 border-b px-3 py-2 md:px-5">
        <BackButton />
        {canEdit && editor ? <EditorToolbar editor={editor} /> : <div className="flex-1" />}
        {locked && seeded && (
          <>
            <span className="h-5 w-px shrink-0 bg-border" aria-hidden />
            <CopyLineButton line={line} />
          </>
        )}
        <NoteMenu
          ws={ws}
          note={note}
          title={title}
          canEdit={canEdit}
          personal={personal}
          onPin={() =>
            locked ? void sendLocked({ pinned: !pinned }) : void savePlain({ pinned: !pinned }).catch(() => {})
          }
          onLock={() => setLockOpen(true)}
          onRemoveLock={() => setRemoveOpen(true)}
          onExport={() => setExportOpen(true)}
          onBeforeDelete={() => {
            clearTimer();
            pending.current = {};
          }}
        />
      </div>

      {/* The whole width scrolls (the scrollbar sits at the window edge); the writing stays at a readable 70ch. */}
      <div className="min-h-0 overflow-y-auto px-4 md:px-8">
        <div ref={scroll} className="relative mx-auto grid w-full max-w-[70ch] gap-4 pt-5 pb-10 text-[15px] md:pt-8">
          <div className="grid gap-2">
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
              onChange={(tags) => (locked ? void sendLocked({ tags }) : void savePlain({ tags }).catch(() => {}))}
            />
          </div>
          {(conflict || locked) && (
            <div className="grid">
              {conflict && <ConflictBar busy={resolving} onLoadNewer={() => void loadNewer()} onKeepMine={keepMine} />}
              {locked && <LockBar clipLeft={clipLeft} />}
            </div>
          )}
          {decryptFailed ? (
            <Warn tone="danger">
              <span>
                <b className="font-medium">This note couldn't be opened on this device.</b> Its encrypted text may be
                damaged. Nothing was changed.
              </span>
            </Warn>
          ) : (
            !seeded && (
              <div className="grid gap-2">
                <span className="sr-only">Opening note…</span>
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="h-4 w-2/3" />
              </div>
            )
          )}
          <div className={seeded ? undefined : "hidden"}>
            <EditorContent editor={editor} />
          </div>
          <LinkCard
            editor={editor}
            hit={links.hit}
            onClose={() => links.setHit(null)}
            canEdit={canEdit && seeded}
            // In a locked note a copied address is cleared from the clipboard again, like Copy line.
            copyText={locked ? copyAndClear : undefined}
            copiedMessage={locked ? "Link copied. Gawi will clear it in 30 seconds while Gawi is open." : "Link copied"}
          />
          {locked && seeded && <FloatingCopy line={line} container={scroll} />}
          {locked && tooLong && (
            <Warn>
              <span>This locked note is getting long. Split it before it reaches the limit.</span>
            </Warn>
          )}
          <div id="note-files" className="mt-6">
            {locked ? (
              <section className="grid gap-2">
                <h3 className="font-medium text-sm">Photos and files</h3>
                <div
                  className="flex items-start gap-2.5 rounded-lg border bg-muted px-3.5 py-3 text-[13px] text-muted-foreground"
                  data-testid="locked-files-off"
                >
                  <Lock className="mt-px size-4 shrink-0" aria-hidden />
                  <span>
                    Photos and files can't be added to locked notes yet. Gawi can't encrypt files, and an unencrypted
                    photo would give away what the note is about.
                  </span>
                </div>
              </section>
            ) : (
              <Attachments ws={ws} target="note" id={note.id} canEdit={canEdit} />
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t px-4 py-2 text-muted-foreground text-xs">
        {locked ? (
          <span aria-live="polite" className="inline-flex items-center gap-1.5 text-ok" data-testid="locked-footer">
            <PixelLock />
            {sealing ? "Encrypting…" : saveFailed ? "Not saved yet" : "Encrypted on this device"}
          </span>
        ) : (
          <span aria-live="polite">
            {conflict && dirty
              ? "Not saved yet"
              : saving
                ? "Saving…"
                : editedText(note.updatedAt, shared ? note.lastEditedByName : null)}
            {!canEdit && " · View only"}
          </span>
        )}
        <span className="tabular-nums">
          {locked ? words : note.words} {(locked ? words : note.words) === 1 ? "word" : "words"}
          {locked && " · counted on this device"}
        </span>
      </div>

      <LockFlow
        ws={ws}
        note={note}
        title={title}
        open={lockOpen}
        onOpenChange={setLockOpen}
        prepare={prepareLock}
        onFailed={lockFailed}
      />
      <RemoveLockSheet open={removeOpen} onOpenChange={setRemoveOpen} title={title} onConfirm={removeLock} />
      <ExportSheet
        open={exportOpen}
        onOpenChange={setExportOpen}
        title={title}
        getDoc={() => (seededRef.current ? (editorRef.current?.getJSON() ?? null) : null)}
      />
    </div>
  );
}

/** The note's ⋯ menu, shared by the editor and the locked cover. Owns the delete confirm. */
function NoteMenu({
  ws,
  note,
  title,
  canEdit,
  personal,
  onPin,
  onLock,
  onRemoveLock,
  onExport,
  onBeforeDelete,
}: {
  ws: string;
  note: Note;
  title: string;
  canEdit: boolean;
  personal: boolean;
  onPin: () => void;
  onLock?: () => void;
  onRemoveLock: () => void;
  onExport: () => void;
  onBeforeDelete?: () => void;
}) {
  const router = useRouter();
  const { unlocked } = useNoteLock();
  const del = useDeleteNote(ws);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const pinned = note.pinned;
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label="Note actions">
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-52">
          {canEdit && (
            <DropdownMenuItem onSelect={onPin}>
              {pinned ? <PinOff /> : <Pin />}
              {pinned ? "Unpin" : "Pin to top"}
            </DropdownMenuItem>
          )}
          {canEdit &&
            (!personal ? (
              // Not offered outside Personal, and the menu says why instead of hiding it without a word.
              <DropdownMenuLabel className="flex items-center gap-2 font-normal text-muted-foreground">
                <Lock className="size-4" aria-hidden />
                Lock is only for Personal notes
              </DropdownMenuLabel>
            ) : note.locked ? (
              <DropdownMenuItem onSelect={onRemoveLock}>
                <LockOpen />
                Remove lock
              </DropdownMenuItem>
            ) : (
              onLock && (
                <DropdownMenuItem onSelect={onLock}>
                  <Lock />
                  Lock this note
                </DropdownMenuItem>
              )
            ))}
          {note.locked ? (
            // The server can't read a locked note: the file is made on this device, while the note is open.
            <DropdownMenuItem onSelect={onExport}>
              <Download />
              Export Markdown
              <span className="ml-auto text-muted-foreground text-xs">
                {unlocked ? "on this device" : "unlock first"}
              </span>
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem asChild>
              <a href={exportUrl(ws, note.id)} download>
                <Download />
                Export Markdown
              </a>
            </DropdownMenuItem>
          )}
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
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Delete this note?"
        description={`"${title || "Untitled"}" will be deleted. This can't be undone.`}
        confirmLabel="Delete note"
        onConfirm={() => {
          onBeforeDelete?.();
          del.mutate(note.id, { onSuccess: () => router.push("/notes") });
        }}
      />
    </>
  );
}
