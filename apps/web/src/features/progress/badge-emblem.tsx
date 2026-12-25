import { cn } from "@/lib/utils";

/**
 * Badge emblems in the habit-grid pixel style of the logo and status art: a 7×7 grid where the lit squares
 * draw what the badge is for. Earned badges light up in the habit colour; locked ones stay grey.
 */
const PATTERNS: Record<string, string[]> = {
  // One lit square: the first day.
  "first-xp": [".......", ".......", ".......", "...#...", ".......", ".......", "......."],
  // A full week in a row.
  "streak-7": [".......", ".......", ".......", "#######", ".......", ".......", "......."],
  // Thirty squares, filling the grid like a month.
  "streak-30": ["#######", "#######", "#######", "#######", "##.....", ".......", "......."],
  // Every square lit.
  "streak-100": ["#######", "#######", "#######", "#######", "#######", "#######", "#######"],
  // A tick: daily goals met.
  "goal-met-30": [".......", "......#", ".....#.", "#...#..", ".#.#...", "..#....", "......."],
  // A ticked box: tasks done.
  "tasks-100": ["#######", "#.....#", "#....##", "##..#.#", "#.##..#", "#.....#", "#######"],
  // Lines on a page: diary.
  "diary-30": [".......", ".#####.", ".......", ".#####.", ".......", ".###...", "......."],
  // A bowl: food.
  "food-days-30": [".......", ".......", "#######", "#.....#", ".#...#.", "..###..", "......."],
  // A coin: money.
  "money-days-30": ["..###..", ".#...#.", "#..#..#", "#.###.#", "#..#..#", ".#...#.", "..###.."],
  // A flag: a goal reached.
  "goal-done": [".####..", ".#####.", ".####..", ".#.....", ".#.....", ".#.....", "###...."],
  // A peak: a big goal.
  "big-goal": [".......", "...#...", "..###..", "..###..", ".#####.", ".#####.", "#######"],
  // Pixel digits.
  "level-5": [".#####.", ".#.....", ".####..", ".....#.", ".....#.", ".#...#.", "..###.."],
  "level-10": ["#..###.", "#.#...#", "#.#...#", "#.#...#", "#.#...#", "#.#...#", "#..###."],
  // A ring: a full year.
  year: ["..###..", ".#...#.", "#.....#", "#.....#", "#.....#", ".#...#.", "..###.."],
};

export function BadgeEmblem({ badge, earned, className }: { badge: string; earned: boolean; className?: string }) {
  const rows = PATTERNS[badge] ?? PATTERNS["first-xp"]!;
  return (
    <svg viewBox="0 0 64 64" className={cn("size-10 shrink-0", className)} aria-hidden>
      <rect
        width="64"
        height="64"
        rx="12"
        className={earned ? "fill-[color-mix(in_srgb,var(--color-habit)_12%,var(--background))]" : "fill-muted"}
      />
      {rows.flatMap((row, y) =>
        [...row].map((c, x) => (
          <rect
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed 7×7 grid
            key={`${x}-${y}`}
            x={6 + x * 7.5}
            y={6 + y * 7.5}
            width="6"
            height="6"
            rx="1.2"
            className={
              c === "#"
                ? earned
                  ? "fill-[var(--color-habit)]"
                  : "fill-muted-foreground/45"
                : earned
                  ? "fill-[color-mix(in_srgb,var(--color-habit)_18%,var(--background))]"
                  : "fill-background/70"
            }
          />
        )),
      )}
    </svg>
  );
}
