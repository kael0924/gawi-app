// Gawi's own icons: each one drawn on a 7 by 7 habit grid, the same squares as the mark (approved 2026-12-25,
// design canvas "Brand assets"). One colour (currentColor) until active, when the squares pop into habit greens
// one by one and the first square keeps breathing. Hover ripples through the squares and press pushes the icon
// in: both are keyed off a parent with the `gi-host` class (globals.css), so a whole button or link reacts.
import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";

export const ICONS = {
  today: ["...X...", "..XXX..", ".XXXXX.", "XXXXXXX", ".X...X.", ".X.X.X.", ".XXXXX."],
  tasks: ["XX.XXXX", "XX.....", ".......", "XX.XXXX", "XX.....", ".......", "XX.XXXX"],
  trackers: [".XXXXX.", "X.....X", "X.XXX.X", "X.X.X.X", "X.XXX.X", "X.....X", ".XXXXX."],
  // The peso sign: a P with two bars across it, for cash you hold.
  cash: [".XXXX..", ".X...X.", "XXXXXXX", ".X...X.", "XXXXXXX", ".X.....", ".X....."],
  money: [".......", "XXXXXXX", "X.....X", "X..X..X", "X.....X", "XXXXXXX", "......."],
  food: [".X.X.X.", "X.X.X..", ".......", "XXXXXXX", "XXXXXXX", ".XXXXX.", "..XXX.."],
  goals: ["XXXXX..", "XXXXXX.", "XXXXX..", "X......", "X......", "X......", "X......"],
  notes: ["XXXXXXX", "X.....X", "X.XXX.X", "X.....X", "X.XX..X", "X....X.", "XXXXX.."],
  diary: ["XX...XX", "X.X.X.X", "X..X..X", "X..X..X", "X..X..X", "XX.X.XX", "..XXX.."],
  calendar: [".X...X.", "XXXXXXX", "X.....X", "X.X.X.X", "X.....X", "X.X.X.X", "XXXXXXX"],
  progress: ["XXXXXXX", "X.XXX.X", ".XXXXX.", "..XXX..", "...X...", "..XXX..", ".XXXXX."],
  review: ["......X", "......X", "...X..X", "...X..X", "X..X..X", "X..X..X", "XXXXXXX"],
  settings: ["..X.X..", ".XXXXX.", "XXX.XXX", "XX...XX", "XXX.XXX", ".XXXXX.", "..X.X.."],
  search: [".XXX...", "X...X..", "X...X..", "X...X..", ".XXXX..", "....XX.", ".....XX"],
  reminders: ["...X...", "..XXX..", ".XXXXX.", ".XXXXX.", ".XXXXX.", "XXXXXXX", "...X..."],
  lock: ["..XXX..", ".X...X.", ".X...X.", "XXXXXXX", "XXX.XXX", "XXX.XXX", "XXXXXXX"],
  photo: ["XXXXXXX", "X.....X", "X.XX..X", "X.....X", "X..X..X", "X.XXX.X", "XXXXXXX"],
  add: ["...X...", "...X...", "...X...", "XXXXXXX", "...X...", "...X...", "...X..."],
  done: [".......", "......X", ".....XX", "X...XX.", "XX.XX..", ".XXX...", "..X...."],
  more: ["X..X..X", ".......", ".......", "X..X..X", ".......", ".......", "X..X..X"],
} as const satisfies Record<string, readonly string[]>;

export type GawiIconName = keyof typeof ICONS;

const GREENS = ["#39d353", "#4ae168", "#26a641", "#4ae168", "#39d353", "#4ae168", "#0e4429", "#39d353"];

const CELLS = Object.fromEntries(
  Object.entries(ICONS).map(([name, rows]) => {
    let i = 0;
    const cells = rows.flatMap((row, y) =>
      [...row].flatMap((ch, x) =>
        ch === "X" ? [{ x, y, green: GREENS[i % GREENS.length]!, delay: `${(x + y) * 22}ms`, first: i++ === 0 }] : [],
      ),
    );
    return [name, cells];
  }),
) as Record<GawiIconName, { x: number; y: number; green: string; delay: string; first: boolean }[]>;

export function GawiIcon({
  name,
  active = false,
  className,
  label,
}: {
  name: GawiIconName;
  active?: boolean;
  className?: string;
  /** Give a label only when the icon stands alone; next to text it stays hidden from screen readers. */
  label?: string;
}) {
  return (
    <svg
      viewBox="-0.2 -0.2 7.4 7.4"
      className={cn("gawi-icon size-4 shrink-0", className)}
      data-active={active || undefined}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {CELLS[name].map((c) => (
        <rect
          key={`${c.x}-${c.y}`}
          x={c.x}
          y={c.y}
          width={0.84}
          height={0.84}
          rx={0.2}
          fill="currentColor"
          className={c.first ? "gi-beat" : undefined}
          style={{ "--g": c.green, "--d": c.delay } as CSSProperties}
        />
      ))}
    </svg>
  );
}
