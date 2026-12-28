// Links in notes and diary entries. Only http, https and mailto addresses are linked or opened, the same rule the
// API's sanitizer applies to saved notes (apps/api/src/lib/tiptap.ts). Locked notes never reach that sanitizer, so
// the editor checks here too.
import { find } from "linkifyjs";

const SAFE = new Set(["http:", "https:", "mailto:"]);

/** True for an absolute http, https or mailto address of sensible length. Never true for javascript: and friends. */
export function isSafeHref(href: unknown): href is string {
  if (typeof href !== "string" || href.length === 0 || href.length > 2000) return false;
  try {
    return SAFE.has(new URL(href).protocol);
  } catch {
    return false;
  }
}

export type FoundLink = { start: number; end: number; href: string };

/**
 * Web and email addresses in plain text, as character ranges with the address to link to. Addresses without a
 * scheme get https, as the editor's own autolink does.
 */
export function findLinks(text: string): FoundLink[] {
  if (!text) return [];
  return find(text, { defaultProtocol: "https" })
    .filter((l) => l.isLink && (l.type === "url" || l.type === "email") && isSafeHref(l.href))
    .map((l) => ({ start: l.start, end: l.end, href: l.href }));
}
