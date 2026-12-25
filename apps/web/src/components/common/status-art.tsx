import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Status pictures drawn with the habit-grid squares from the activity grid and the app icon (chosen 2026-12-25).
 * Greens are content, grey squares are "off", the brand colour marks the problem. Plain SVG with theme tokens,
 * so it works in server components and in both themes.
 */
export type StatusKind = "empty" | "offline" | "not-found" | "forbidden" | "error";

// One row per line: "." empty square, "o" grey (off), "x" brand (the problem), "+" dashed outline, "X" green.
const ART: Record<StatusKind, string[]> = {
  empty: ["...........", "...........", ".....X.....", "....XXX....", ".....X.....", "...........", "..........."],
  offline: ["..ooooooo..", ".o.......o.", "o..ooooo..o", "..o.....o..", "....ooo....", "...........", ".....x....."],
  "not-found": [
    "...........",
    "X.X.XXX.X.X",
    "X.X.X.X.X.X",
    "XXX.X.X.XXX",
    "..X.X.X...X",
    "..X.XXX...X",
    "...........",
  ],
  forbidden: ["....ooo....", "...o...o...", "...o...o...", "..ooooooo..", "..oooxooo..", "..ooo.ooo..", "..ooooooo.."],
  error: ["...........", ".....x.....", ".....x.....", ".....x.....", "...........", ".....x.....", "..........."],
};
const LABEL: Record<StatusKind, string> = {
  empty: "Nothing here yet",
  offline: "No internet connection",
  "not-found": "Page not found",
  forbidden: "Not allowed",
  error: "Something went wrong",
};
const LEVELS = [1, 2, 3, 2, 3, 1, 2, 3];
const P = 13;
const S = 10;

function fill(ch: string, i: number) {
  if (ch === ".") return "var(--cell-0)";
  if (ch === "o") return "var(--cell-off)";
  if (ch === "x") return "var(--brand)";
  return `var(--cell-${LEVELS[i % LEVELS.length]})`;
}

export function StatusArt({ kind, className }: { kind: StatusKind; className?: string }) {
  const rows = ART[kind];
  const w = rows[0]!.length * P - (P - S);
  const h = rows.length * P - (P - S);
  let green = 0;
  return (
    <svg
      viewBox={`-2 -2 ${w + 4} ${h + 4}`}
      role="img"
      aria-label={LABEL[kind]}
      className={cn("h-auto w-32", className)}
    >
      {rows.flatMap((row, y) =>
        [...row].map((ch, x) => {
          const key = `${x}-${y}`;
          if (ch === "+")
            return (
              <rect
                key={key}
                x={x * P}
                y={y * P}
                width={S}
                height={S}
                rx={2.2}
                fill="none"
                stroke="var(--cell-3)"
                strokeWidth={1.6}
                strokeDasharray="2.4 2"
              />
            );
          return (
            <rect
              key={key}
              x={x * P}
              y={y * P}
              width={S}
              height={S}
              rx={2.2}
              fill={fill(ch, ch === "X" ? green++ : 0)}
            />
          );
        }),
      )}
    </svg>
  );
}

/** The full status block: picture, title, a sentence, and what to do next. */
export function StatusPanel({
  kind,
  title,
  children,
  action,
  className,
  bordered = true,
}: {
  kind: StatusKind;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
  bordered?: boolean;
}) {
  return (
    <div
      className={cn(
        "grid place-items-center gap-3 px-6 py-12 text-center",
        bordered && "rounded-lg border border-dashed",
        className,
      )}
    >
      <StatusArt kind={kind} className="mb-1" />
      <p className="font-medium">{title}</p>
      {children && <div className="max-w-sm text-muted-foreground text-sm">{children}</div>}
      {action && <div className="flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}
