// Gawi mark: a lowercase "g" drawn in the squares of the habit activity grid (chosen 2026-12-25, docs/design/gawi-proposal/brand.html).
export const MARK_SHAPE = [".XXXX", "X...X", "X...X", "X...X", ".XXXX", "....X", "XXXX."];
const SHADES = [3, 4, 2, 4, 3, 4, 1, 3, 4, 2, 4, 3, 2, 4, 3, 4, 2, 3, 4, 3];
const GREENS = ["", "#0e4429", "#26a641", "#39d353", "#4ae168"];

const S = 7.2;
const GAP = 1.5;
const OX = (64 - (5 * S + 4 * GAP)) / 2;
const OY = (64 - (7 * S + 6 * GAP)) / 2;

export const MARK_CELLS = MARK_SHAPE.flatMap((row, r) =>
  [...row].flatMap((c, col) =>
    c === "X" ? [{ x: +(OX + col * (S + GAP)).toFixed(2), y: +(OY + r * (S + GAP)).toFixed(2) }] : [],
  ),
).map((cell, i) => ({ ...cell, shade: GREENS[SHADES[i % SHADES.length] ?? 3] ?? GREENS[3] }));

/** The mark alone. `mono` draws it in currentColor. */
export function GawiMark({
  size = 24,
  mono = false,
  className,
}: {
  size?: number;
  mono?: boolean;
  className?: string;
}) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true" className={className}>
      {MARK_CELLS.map((c) => (
        <rect
          key={`${c.x}-${c.y}`}
          x={c.x}
          y={c.y}
          width={S}
          height={S}
          rx={1.6}
          fill={mono ? "currentColor" : c.shade}
        />
      ))}
    </svg>
  );
}

/** The app tile: dark rounded square with the green mark. */
export function GawiTile({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <span
      className={`inline-grid shrink-0 place-items-center bg-[#18181b] shadow-[inset_0_0_0_1px_rgba(255,255,255,.1)] ${className ?? ""}`}
      style={{ width: size, height: size, borderRadius: size * 0.225 }}
    >
      <GawiMark size={Math.round(size * 0.78)} />
    </span>
  );
}

export function GawiLockup({ size = 28 }: { size?: number }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <GawiTile size={size} />
      <span className="font-semibold tracking-[-0.045em]" style={{ fontSize: size * 0.72 }}>
        gawi
      </span>
    </span>
  );
}
