// Pictures drawn in habit squares (11 by 9) for the signed-out pages. Each page decides which squares are lit;
// lit squares take the four habit greens. "X" is the picture, "o" an outline a page may light separately.
import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

export const GREENS = ["#26a641", "#39d353", "#0e4429", "#4ae168"];

export const ART = {
  mail: [
    "...........",
    ".XXXXXXXXX.",
    ".XX.....XX.",
    ".X.X...X.X.",
    ".X..X.X..X.",
    ".X...X...X.",
    ".X.......X.",
    ".XXXXXXXXX.",
    "...........",
  ],
  lock: [
    "...........",
    "....ooo....",
    "...o...o...",
    "...o...o...",
    "..XXXXXXX..",
    "..XXXXXXX..",
    "..XXX.XXX..",
    "..XXXXXXX..",
    "...........",
  ],
  open: [
    "...........",
    ".XXXXXXXXX.",
    ".X.X...X.X.",
    ".X..XXX..X.",
    ".X.......X.",
    ".X..XXX..X.",
    ".X.......X.",
    ".XXXXXXXXX.",
    "...........",
  ],
  key: [
    "...........",
    "...........",
    ".XXX.......",
    "X...X......",
    "X...XXXXXXX",
    "X...X..X.X.",
    ".XXX...X.X.",
    "...........",
    "...........",
  ],
  phone: [
    "...........",
    "...XXXXX...",
    "...X...X...",
    "...X...X...",
    "...X...X...",
    "...X...X...",
    "...XX.XX...",
    "...XXXXX...",
    "...........",
  ],
  shield: [
    "...........",
    "..XXXXXXX..",
    "..X.....X..",
    "..X..X..X..",
    "..X.XXX.X..",
    "...X.X.X...",
    "....X.X....",
    ".....X.....",
    "...........",
  ],
  g: [
    "....XXXX...",
    "...X....X..",
    "...X....X..",
    "...X....X..",
    "....XXXXX..",
    ".........X.",
    "...XXXXX...",
    "...........",
    "...........",
  ],
} as const;

export type ArtName = keyof typeof ART;
export type Cell = { i: number; r: number; c: number; ch: string };

/** Number of "X" squares in a picture. */
export const squaresIn = (name: ArtName) => ART[name].join("").split("X").length - 1;

export function PixelArt({
  name,
  isOn,
  order = "row",
  small,
  busy,
  shake = 0,
}: {
  name: ArtName;
  /** Whether a square is lit; `i` counts the picture's X squares in `order`. */
  isOn: (cell: Cell) => boolean;
  /** Count squares by row (reading order) or by column (left to right). */
  order?: "row" | "col";
  small?: boolean;
  /** A wave runs through the lit squares while something is being checked. */
  busy?: boolean;
  /** Change this number to shake the picture once (a wrong answer). */
  shake?: number;
}) {
  const reduce = useReducedMotion();
  const rows: readonly string[] = ART[name];
  const index = new Map<string, number>();
  let n = 0;
  if (order === "col") {
    for (let c = 0; c < 11; c++)
      for (let r = 0; r < rows.length; r++) if (rows[r]?.[c] === "X") index.set(`${r}-${c}`, n++);
  } else {
    rows.forEach((row, r) => {
      [...row].forEach((ch, c) => {
        if (ch === "X") index.set(`${r}-${c}`, n++);
      });
    });
  }
  return (
    <motion.div
      key={shake}
      aria-hidden="true"
      initial={false}
      animate={shake && !reduce ? { x: [0, -9, 8, -6, 4, 0] } : { x: 0 }}
      transition={{ duration: 0.42 }}
      className={cn(
        "grid",
        small
          ? "w-full grid-cols-[repeat(11,minmax(0,1fr))] gap-[5px]"
          : "grid-cols-[repeat(11,var(--c))] gap-[7px] [--c:26px]",
      )}
    >
      {rows.flatMap((row, r) =>
        [...row].map((ch, c) => {
          const i = index.get(`${r}-${c}`) ?? -1;
          const on = ch !== "." && isOn({ i, r, c, ch });
          const color = on ? GREENS[(r + c) % 4] : undefined;
          const wave = on && busy && !reduce;
          return (
            <motion.span
              // biome-ignore lint/suspicious/noArrayIndexKey: a fixed 11 by 9 grid; position is the identity
              key={`${name}-${r}-${c}`}
              initial={{ scale: 0.6, opacity: 0 }}
              animate={wave ? { scale: [1, 0.78, 1], opacity: [1, 0.55, 1] } : { scale: on ? 1 : 0.86, opacity: 1 }}
              transition={
                wave
                  ? { duration: 0.9, repeat: Number.POSITIVE_INFINITY, delay: c * 0.07, ease: "easeInOut" }
                  : { type: "spring", stiffness: 500, damping: 26, delay: (r * 11 + c) * 0.004 }
              }
              style={color ? { backgroundColor: color } : undefined}
              className={cn(
                "transition-colors duration-300",
                small ? "aspect-square w-full rounded-[5px]" : "size-[var(--c)] rounded-[7px]",
                !color && (ch === "." ? "bg-muted" : "bg-zinc-300 dark:bg-zinc-700"),
              )}
            />
          );
        }),
      )}
    </motion.div>
  );
}
