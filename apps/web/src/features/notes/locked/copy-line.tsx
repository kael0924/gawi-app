"use client";
// Copy the line you are on, in an open locked note (design: locked-notes.html, editor, copyLine()). Logins are
// usually one line each, so copying a whole line is the quickest way to paste a password somewhere else. The
// clipboard is cleared after 30 seconds, but browsers only allow that while Gawi has focus, and the toast says so.
import type { Editor } from "@tiptap/react";
import { Copy } from "lucide-react";
import { type RefObject, useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const CLEAR_AFTER_MS = 30_000;

// Module level, so the clear still happens when the note locks or you open another note within the 30 seconds.
let clearAt = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
const subs = new Set<() => void>();
const notify = () => {
  for (const fn of subs) fn();
};

/** Copies text and clears the clipboard 30 seconds later if Gawi still has focus. False when copying failed. */
export async function copyAndClear(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    return false;
  }
  if (timer) clearTimeout(timer);
  clearAt = Date.now() + CLEAR_AFTER_MS;
  timer = setTimeout(() => {
    timer = null;
    clearAt = 0;
    notify();
    if (!document.hasFocus()) return;
    navigator.clipboard.writeText("").then(
      () => toast("Clipboard cleared"),
      () => {},
    );
  }, CLEAR_AFTER_MS);
  notify();
  return true;
}

const subscribe = (fn: () => void) => {
  subs.add(fn);
  return () => {
    subs.delete(fn);
  };
};

/** Seconds until the clipboard is cleared, or 0 when nothing is waiting. */
export function useClipboardLeft(): number {
  const at = useSyncExternalStore(
    subscribe,
    () => clearAt,
    () => 0,
  );
  // 0 until the effect below reads the clock: Next refuses Date.now() while rendering on the server.
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!at) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [at]);
  if (!at) return 0;
  // Before the clock is read, show the full wait rather than flashing 0 (or a huge number) for a frame.
  if (!now) return CLEAR_AFTER_MS / 1000;
  return Math.min(CLEAR_AFTER_MS / 1000, Math.max(0, Math.ceil((at - now) / 1000)));
}

type Block = { text: string; el: HTMLElement };

/** The text block the cursor is in (a paragraph, heading or list line), and whether the editor has focus. */
function useCurrentBlock(editor: Editor | null) {
  const [block, setBlock] = useState<Block | null>(null);
  const [focused, setFocused] = useState(false);
  const [picked, setPicked] = useState(false);
  useEffect(() => {
    if (!editor) return;
    const read = () => {
      const { $from } = editor.state.selection;
      if (!$from.parent.isTextblock || $from.depth < 1) return setBlock(null);
      const el = editor.view.nodeDOM($from.before($from.depth));
      setBlock(el instanceof HTMLElement ? { text: $from.parent.textContent, el } : null);
    };
    const onFocus = () => {
      setFocused(true);
      setPicked(true);
      read();
    };
    const onBlur = () => setFocused(false);
    editor.on("selectionUpdate", read);
    editor.on("update", read);
    editor.on("focus", onFocus);
    editor.on("blur", onBlur);
    return () => {
      editor.off("selectionUpdate", read);
      editor.off("update", read);
      editor.off("focus", onFocus);
      editor.off("blur", onBlur);
    };
  }, [editor]);
  return { block: picked ? block : null, focused };
}

/**
 * The copy action for one editor: `copy()` copies the current line, flashes it green and shows the toast.
 * `block` is null until a line has been clicked.
 */
export function useCopyLine(editor: Editor | null, container: RefObject<HTMLElement | null>) {
  const { block, focused } = useCurrentBlock(editor);
  const [flash, setFlash] = useState<{ top: number; left: number; width: number; height: number } | null>(null);

  const copy = useCallback(async () => {
    if (!block?.text.trim()) {
      toast("Click a line first, then copy it.");
      return;
    }
    if (!(await copyAndClear(block.text))) {
      toast.error("This browser didn't allow copying. Select the text and copy it instead.");
      return;
    }
    const box = container.current;
    if (box) {
      const r = block.el.getBoundingClientRect();
      const c = box.getBoundingClientRect();
      setFlash({ top: r.top - c.top + box.scrollTop, left: r.left - c.left, width: r.width, height: r.height });
      window.setTimeout(() => setFlash(null), 900);
    }
    toast("Copied. Gawi will clear it in 30 seconds while Gawi is open.");
  }, [block, container]);

  return { block, focused, copy, flash };
}

type CopyLine = ReturnType<typeof useCopyLine>;

/** Toolbar button: copies the line you are on (works from the keyboard after leaving the editor too). */
export function CopyLineButton({ line }: { line: CopyLine }) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="h-11 shrink-0 gap-1.5 px-2 transition-transform max-md:min-w-11 sm:h-9 active:scale-95 motion-reduce:transition-none"
      disabled={!line.block?.text.trim()}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => void line.copy()}
      title="Copy the line you are on"
      aria-label="Copy line"
      data-testid="copy-line"
    >
      <Copy />
      <span className="max-md:sr-only">Copy line</span>
    </Button>
  );
}

/** The small "Copy" next to the clicked line, and the green flash after copying. Render inside `container`. */
export function FloatingCopy({ line, container }: { line: CopyLine; container: RefObject<HTMLElement | null> }) {
  const [top, setTop] = useState<number | null>(null);
  const { block, focused } = line;
  const show = focused && !!block?.text.trim();

  useEffect(() => {
    const box = container.current;
    if (!show || !block || !box) return setTop(null);
    const place = () => {
      const r = block.el.getBoundingClientRect();
      const c = box.getBoundingClientRect();
      setTop(r.top - c.top + box.scrollTop + r.height / 2);
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [show, block, container]);

  return (
    <>
      {line.flash && (
        <span
          aria-hidden
          className="pointer-events-none absolute z-[1] rounded-[5px] bg-ok/15 motion-safe:animate-out motion-safe:fade-out motion-safe:duration-900"
          style={{
            top: line.flash.top,
            left: line.flash.left - 4,
            width: line.flash.width + 8,
            height: line.flash.height,
          }}
        />
      )}
      {show && top !== null && (
        <button
          type="button"
          // Keep focus and the cursor in the editor.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => void line.copy()}
          style={{ top }}
          className={cn(
            "-translate-y-1/2 absolute -right-2 z-[3] inline-flex h-11 items-center gap-1.5 rounded-[7px] border border-input bg-background px-2.5 font-medium text-[12.5px] shadow-md sm:h-7 md:-right-6",
            "transition-[transform,background-color] hover:bg-accent active:scale-95 motion-safe:animate-in motion-safe:fade-in motion-reduce:transition-none",
            "[&_svg]:size-3.5",
          )}
          aria-label="Copy this line"
          data-testid="copy-line-floating"
        >
          <Copy aria-hidden />
          Copy
        </button>
      )}
    </>
  );
}
