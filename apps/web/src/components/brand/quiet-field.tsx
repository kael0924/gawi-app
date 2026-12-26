// Sign-in background: a field of tiny squares; a few light up green and fade, like days being logged.
// Deterministic (seeded), so server and client render the same thing. Motion stops with reduced motion.
const STEP = 22;
const COLS = 90;
const ROWS = 50;

function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

const rand = seeded(11);
const ALL = Array.from({ length: 140 }, () => ({
  x: Math.floor(rand() * COLS) * STEP + STEP / 2 - 2,
  y: Math.floor(rand() * ROWS) * STEP + STEP / 2 - 2,
  delay: +(rand() * 8).toFixed(2),
  duration: +(4 + rand() * 5).toFixed(2),
}));
// Drop squares that landed on the same spot.
const LIT = ALL.filter((d, i) => ALL.findIndex((e) => e.x === d.x && e.y === d.y) === i);

/** `id` names the dot pattern; give each field on a page its own (a pattern in a hidden subtree draws nothing). */
export function QuietField({ id = "gawi-field" }: { id?: string }) {
  return (
    <svg aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full">
      <defs>
        <pattern id={id} width={STEP} height={STEP} patternUnits="userSpaceOnUse">
          <rect x={STEP / 2 - 2} y={STEP / 2 - 2} width="4" height="4" rx="1" className="fill-border" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
      {LIT.map((d) => (
        <rect
          key={`${d.x}-${d.y}`}
          x={d.x}
          y={d.y}
          width="4"
          height="4"
          rx="1"
          className="quiet-cell fill-border"
          style={{ animationDelay: `${d.delay}s`, animationDuration: `${d.duration}s` }}
        />
      ))}
    </svg>
  );
}
