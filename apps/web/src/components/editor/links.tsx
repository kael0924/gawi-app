"use client";
// Links in the Tiptap editors (notes, diary). A click on a link shows the link card (Open, Copy, Remove link);
// Cmd or Ctrl click opens it straight away. Only http, https and mailto addresses are linked or opened.
import { findLinks, isSafeHref } from "@gawi/notes-core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { type Editor, Extension, getMarkRange } from "@tiptap/react";
import { Copy, ExternalLink, Link2, X } from "lucide-react";
import { type ReactNode, type RefObject, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ResponsiveDialog } from "@/components/common/responsive-dialog";
import { Button } from "@/components/ui/button";
import { useIsMobile } from "@/hooks/use-mobile";

/** StarterKit's `link` options for every Gawi editor. */
export const LINK_OPTIONS = {
  openOnClick: false,
  autolink: true,
  linkOnPaste: true,
  defaultProtocol: "https",
  // Tiptap also asks this about the typed text before it adds https ("gawi.app/x"), so an address with no scheme
  // passes when it looks like a host; anything naming a scheme must be http, https or mailto.
  isAllowedUri: (url: string) => isSafeHref(url) || /^[a-z0-9][^\s:/?#]*\.[^\s:/?#]+(?:[/?#]|$)/i.test(url),
  // Tiptap's own rule (a dot in the host, not a bare IP), and an address that names a scheme must be a safe one.
  shouldAutoLink: (value: string) => {
    const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(value)?.[1]?.toLowerCase();
    if (scheme && !value.includes("@")) return scheme === "http" || scheme === "https";
    if (scheme === "mailto") return true;
    const host = (value.includes("@") ? (value.split("@").pop() ?? "") : value).split(/[/?#:]/)[0] ?? "";
    return /\./.test(host) && !/^\d{1,3}(\.\d{1,3}){3}$/.test(host);
  },
} as const;

/**
 * Links web addresses that sit in the text without a link mark (notes written before links were detected). One
 * transaction that is not an edit: no undo step, no onUpdate, so opening a note never saves it.
 */
export function linkifyPlainAddresses(editor: Editor | null) {
  if (!editor || editor.isDestroyed) return;
  const { state } = editor;
  const link = state.schema.marks.link;
  if (!link) return;
  const code = state.schema.marks.code;
  const tr = state.tr;
  state.doc.descendants((node, pos) => {
    if (node.type.spec.code) return false;
    if (!node.isText || !node.text) return;
    if (link.isInSet(node.marks) || code?.isInSet(node.marks)) return;
    for (const l of findLinks(node.text)) tr.addMark(pos + l.start, pos + l.end, link.create({ href: l.href }));
  });
  if (!tr.steps.length) return;
  tr.setMeta("addToHistory", false).setMeta("preventUpdate", true).setMeta("preventAutolink", true);
  editor.view.dispatch(tr);
}

export type LinkHit = { href: string; from: number; to: number; top: number; left: number };

const openKey = new PluginKey<{ from: number; to: number } | null>("gawiOpenLink");

/** Opens a safe address in a new tab. False when the address isn't one Gawi opens. */
export function openHref(href: string) {
  if (!isSafeHref(href)) return false;
  window.open(href, "_blank", "noopener,noreferrer");
  return true;
}

/**
 * The editor side of the link card: finds the link under a click, opens it on Cmd or Ctrl click, and tints the
 * link whose card is showing. `onOpen` gets the link and where its card goes, relative to `anchor`.
 */
const LinkClicks = Extension.create<{
  onOpen: (hit: LinkHit) => void;
  anchor: RefObject<HTMLElement | null>;
}>({
  name: "gawiLinkClicks",
  addOptions() {
    return { onOpen: () => {}, anchor: { current: null } };
  },
  addProseMirrorPlugins() {
    const { onOpen, anchor } = this.options;
    return [
      new Plugin({
        key: openKey,
        state: {
          init: () => null,
          apply: (tr, value) => {
            const meta = tr.getMeta(openKey);
            if (meta !== undefined) return meta;
            if (!value || !tr.docChanged) return value;
            return null;
          },
        },
        props: {
          decorations(state) {
            const open = openKey.getState(state);
            return open
              ? DecorationSet.create(state.doc, [Decoration.inline(open.from, open.to, { class: "link-open" })])
              : null;
          },
          handleClick(view, pos, event) {
            if (event.button !== 0) return false;
            const a = (event.target as HTMLElement | null)?.closest?.("a");
            if (!a || !view.dom.contains(a)) return false;
            const type = view.state.schema.marks.link;
            if (!type) return false;
            const range = getMarkRange(view.state.doc.resolve(pos), type);
            const mark = range && view.state.doc.nodeAt(range.from)?.marks.find((m) => m.type === type);
            const href = String(mark?.attrs.href ?? "");
            if (!range || !href) return false;
            if (event.metaKey || event.ctrlKey) {
              openHref(href);
              return true;
            }
            const box = anchor.current?.getBoundingClientRect();
            const r = a.getBoundingClientRect();
            onOpen({
              href,
              from: range.from,
              to: range.to,
              top: box ? r.bottom - box.top + 6 : 0,
              // Under the link, kept inside the writing column (the card is 340px wide).
              left: box ? Math.max(0, Math.min(r.left - box.left, box.width - 340)) : 0,
            });
            view.dispatch(view.state.tr.setMeta(openKey, { from: range.from, to: range.to }));
            // Let the click place the cursor as usual, so the link can still be edited.
            return false;
          },
          handleDOMEvents: {
            // A link never navigates by itself, also in a read-only editor; Cmd-click is handled above.
            click(view, event) {
              const a = (event.target as HTMLElement | null)?.closest?.("a");
              if (a && view.dom.contains(a)) event.preventDefault();
              return false;
            },
          },
        },
      }),
    ];
  },
});

const isMac = () =>
  typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/**
 * Link card state for one editor. Add `extension` to the editor's extensions and render `<LinkCard>` inside the
 * element `anchor` points at (it must be `relative` and wrap the editor content).
 */
export function useLinkCard(anchor: RefObject<HTMLElement | null>) {
  const [hit, setHit] = useState<LinkHit | null>(null);
  const extension = useMemo(() => LinkClicks.configure({ onOpen: setHit, anchor }), [anchor]);
  return { extension, hit, setHit };
}

function Address({ href }: { href: string }) {
  let host = "";
  let rest = href;
  try {
    const u = new URL(href);
    if (u.protocol === "mailto:") return <span className="truncate text-foreground">{href.slice(7)}</span>;
    host = u.host;
    rest = `${u.pathname === "/" ? "" : u.pathname}${u.search}${u.hash}`;
  } catch {}
  return (
    <span className="truncate" title={href}>
      <b className="font-medium text-foreground">{host}</b>
      {rest}
    </span>
  );
}

/** The card: Open, Copy, Remove link. A popover under the link on desktop, a bottom sheet on a phone. */
export function LinkCard({
  editor,
  hit,
  onClose,
  canEdit,
  copyText,
  copiedMessage = "Link copied",
}: {
  editor: Editor | null;
  hit: LinkHit | null;
  onClose: () => void;
  canEdit: boolean;
  /** How Copy writes the clipboard (a locked note clears it again after a while). True when it worked. */
  copyText?: (text: string) => Promise<boolean>;
  copiedMessage?: string;
}) {
  const mobile = useIsMobile();
  const card = useRef<HTMLDivElement>(null);
  const close = useCallback(() => {
    onClose();
    if (editor && !editor.isDestroyed && openKey.getState(editor.state))
      editor.view.dispatch(editor.state.tr.setMeta(openKey, null));
  }, [editor, onClose]);
  const closeRef = useRef(close);
  closeRef.current = close;

  // Closes on Escape, a click elsewhere, typing, or the cursor leaving the link.
  useEffect(() => {
    if (!hit || !editor) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      closeRef.current();
      editor.commands.focus();
    };
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (card.current?.contains(t)) return;
      if (editor.view.dom.contains(t) && (t as HTMLElement).closest?.("a")) return;
      closeRef.current();
    };
    const onTx = ({ transaction }: { transaction: { docChanged: boolean } }) => {
      if (transaction.docChanged) closeRef.current();
    };
    const onSel = () => {
      const { from, to } = editor.state.selection;
      if (from < hit.from || to > hit.to) closeRef.current();
    };
    document.addEventListener("keydown", onKey);
    if (!mobile) document.addEventListener("pointerdown", onDown);
    editor.on("transaction", onTx);
    editor.on("selectionUpdate", onSel);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
      editor.off("transaction", onTx);
      editor.off("selectionUpdate", onSel);
    };
  }, [hit, editor, mobile]);

  if (!hit || !editor) return null;
  const { href, from, to } = hit;

  const open = () => {
    if (!openHref(href)) toast.error("Gawi only opens web and email links.");
    close();
  };
  const copy = () => {
    const write =
      copyText ??
      ((t: string) =>
        navigator.clipboard.writeText(t).then(
          () => true,
          () => false,
        ));
    void write(href).then((done) =>
      done
        ? toast(copiedMessage)
        : toast.error("This browser didn't allow copying. Select the address and copy it instead."),
    );
    close();
  };
  const remove = () => {
    const text = editor.state.doc.textBetween(from, to);
    close();
    editor.chain().focus().setTextSelection({ from, to }).unsetLink().setTextSelection(to).run();
    toast("Link removed. The text stays.", {
      action: {
        label: "Undo",
        onClick: () => {
          if (editor.isDestroyed || editor.state.doc.textBetween(from, to) !== text) return;
          editor.chain().focus().setTextSelection({ from, to }).setLink({ href }).setTextSelection(to).run();
        },
      },
    });
  };

  const actions: [string, ReactNode, () => void][] = [
    ["Open", <ExternalLink key="o" aria-hidden />, open],
    ["Copy", <Copy key="c" aria-hidden />, copy],
    ...(canEdit ? ([["Remove link", <X key="r" aria-hidden />, remove]] as [string, ReactNode, () => void][]) : []),
  ];

  if (mobile)
    return (
      <ResponsiveDialog open onOpenChange={(o) => !o && close()} title="Link">
        <div className="grid gap-1 pb-2">
          <p className="mb-2 flex min-w-0 items-center gap-2 text-muted-foreground text-sm">
            <Link2 className="size-4 shrink-0" aria-hidden />
            <Address href={href} />
          </p>
          {actions.map(([label, icon, run]) => (
            <Button key={label} variant="ghost" className="h-11 justify-start text-[15px]" onClick={run}>
              {icon}
              {label}
            </Button>
          ))}
        </div>
      </ResponsiveDialog>
    );

  return (
    <div
      ref={card}
      role="dialog"
      aria-label="Link"
      className="fade-in-0 zoom-in-95 absolute z-40 w-[340px] max-w-full origin-top-left animate-in rounded-xl border bg-popover p-1.5 text-popover-foreground shadow-lg duration-150 motion-reduce:animate-none"
      style={{ top: hit.top, left: hit.left }}
    >
      <p className="mb-1 flex min-w-0 items-center gap-2 border-b px-2 pt-1.5 pb-2 text-[13px] text-muted-foreground">
        <Link2 className="size-4 shrink-0" aria-hidden />
        <Address href={href} />
      </p>
      <div className="flex gap-0.5">
        {actions.map(([label, icon, run]) => (
          <Button
            key={label}
            variant="ghost"
            size="sm"
            className="flex-1 transition-[background-color,transform] active:scale-95 motion-reduce:transition-none"
            // Keep the cursor in the editor.
            onMouseDown={(e) => e.preventDefault()}
            onClick={run}
          >
            {icon}
            {label}
          </Button>
        ))}
      </div>
      <p className="px-2 pt-1.5 pb-0.5 text-[11.5px] text-muted-foreground">
        <kbd className="rounded border border-b-2 px-1 font-sans text-[11px]">{isMac() ? "⌘" : "Ctrl"}</kbd> click opens
        a link straight away
      </p>
    </div>
  );
}
