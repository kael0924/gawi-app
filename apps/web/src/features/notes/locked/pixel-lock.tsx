// The locked-notes lock, drawn on the same 7 by 7 habit grid as Gawi's icons (design: locked-notes.html, px()/bigLock()).
// Closed it is the brand `lock` icon; open, the right side of the shackle lifts away and the squares turn habit green,
// popping in one by one (no pop when the person asked for reduced motion).
import type { CSSProperties } from "react";
import { ICONS } from "@/components/brand/gawi-icon";
import { cn } from "@/lib/utils";

const SHAPES = {
  closed: ICONS.lock,
  open: ["..XXX..", ".X...X.", ".X.....", "XXXXXXX", "XXX.XXX", "XXX.XXX", "XXXXXXX"],
} as const satisfies Record<string, readonly string[]>;

export function PixelLock({
  size = "sm",
  open = false,
  className,
}: {
  /** sm: a 14px glyph in currentColor (list rows, chips). lg: the big lock on the unlock card and set-up screens. */
  size?: "sm" | "lg";
  open?: boolean;
  className?: string;
}) {
  const cells = SHAPES[open ? "open" : "closed"].join("");
  const lg = size === "lg";
  return (
    <span
      // A new key when it opens, so the pop plays again each time.
      key={open ? "open" : "closed"}
      aria-hidden="true"
      className={cn(
        "inline-grid shrink-0 align-middle",
        lg ? "grid-cols-[repeat(7,9px)] gap-0.5" : "grid-cols-[repeat(7,2px)]",
        !lg && open && "text-ok",
        className,
      )}
    >
      {[...cells].map((ch, i) => {
        const on = ch === "X";
        return (
          <i
            // biome-ignore lint/suspicious/noArrayIndexKey: a fixed 7 by 7 grid; position is the identity
            key={i}
            style={on && open ? ({ animationDelay: `${i * 28}ms` } as CSSProperties) : undefined}
            className={cn(
              "block",
              lg ? "size-[9px] rounded-[2px]" : "size-[2px]",
              on && !lg && "bg-current",
              on && lg && (open ? "bg-[var(--cell-2)]" : "bg-foreground"),
              !on && lg && "bg-[var(--cell-0)]",
              on && open && "animate-[gi-pop_420ms_cubic-bezier(0.2,0.9,0.3,1.4)_both] motion-reduce:animate-none",
            )}
          />
        );
      })}
    </span>
  );
}
