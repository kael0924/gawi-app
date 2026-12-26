"use client";
// The moment between signing in (or finishing onboarding) and the home page: the Gawi "g" draws itself square by
// square while Today loads behind it. Shown once per sign-in, never on ordinary navigation or reloads.
//
// How it avoids a flash of the app: the page that signs you in calls queueSplash() before its full-page redirect.
// SPLASH_SCRIPT (inlined in <head> by the root layout) sees the flag before first paint and sets html[data-splash],
// which CSS uses to show the splash markup that AppShell always renders. The component below then waits for the
// drawing and for Today's data, fades out, and clears both.
import { useIsFetching } from "@tanstack/react-query";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useMe } from "@/lib/api";
import { useShowXp } from "@/lib/preferences";
import { useProgress } from "@/lib/progress";
import { MARK_SHAPE } from "./gawi-mark";
import { QuietField } from "./quiet-field";

const KEY = "gawi:splash";
type Variant = "back" | "welcome";

export function queueSplash(variant: Variant = "back") {
  try {
    sessionStorage.setItem(KEY, variant);
  } catch {
    // Private mode without storage: no splash, nothing else changes.
  }
}

// Only app pages show it; anywhere else the flag is dropped so it can't fire later by surprise.
// Also on every fresh launch of the installed app (home-screen shortcut): a new launch starts a new session, so
// "gawi:launched" is empty and the splash plays once. Reloads and switching back to the app don't replay it, and
// browser tabs keep the sign-in-only behaviour.
export const SPLASH_SCRIPT = `try{var k="${KEY}",l="gawi:launched",p=location.pathname,s=sessionStorage,app=!/^\\/(sign-in|sign-up|two-factor|forgot-password|reset-password|welcome)/.test(p),pwa=matchMedia("(display-mode: standalone)").matches||navigator.standalone===true;if(!app)s.removeItem(k);else{if(!s.getItem(k)&&pwa&&!s.getItem(l))s.setItem(k,"back");s.setItem(l,"1");if(s.getItem(k))document.documentElement.setAttribute("data-splash","")}}catch(e){}`;

// The pen's path through the "g": the bowl anticlockwise from the top right, the stem down, then the tail.
const STROKE = [
  "0,4",
  "0,3",
  "0,2",
  "0,1",
  "1,0",
  "2,0",
  "3,0",
  "4,1",
  "4,2",
  "4,3",
  "4,4",
  "1,4",
  "2,4",
  "3,4",
  "5,4",
  "6,3",
  "6,2",
  "6,1",
  "6,0",
];
// Shade per square in pen order, from the same greens as the Progress grid (--cell-2 and --cell-3).
const SHADES = [3, 2, 3, 3, 2, 3, 3, 2, 3, 3, 2, 3, 2, 3, 3, 2, 3, 3, 2];
const CELLS = MARK_SHAPE.flatMap((row, r) =>
  [...row].flatMap((ch, c) => (ch === "X" ? [{ r, c, order: STROKE.indexOf(`${r},${c}`) }] : [])),
);
// The sign-in field's grid (QuietField): a 4px dot centred in every 22px cell. The "g" is drawn on it, one dot per square.
const PITCH = 22;
const SQUARE = 16;
const COLS = 5;
const ROWS = 7;
const STEP = 45; // ms between squares
const DRAWN = (STROKE.length - 1) * STEP + 420;
const MIN_SHOWN = DRAWN + 650;
const MAX_SHOWN = 3200;
const LEAVE_MS = 560;

let started: { variant: Variant; since: number } | false | null = null;

function greeting(variant: Variant, name?: string | null) {
  const first = name?.trim().split(/\s+/)[0];
  if (variant === "welcome") return first ? `All set, ${first}.` : "All set.";
  const h = new Date().getHours();
  const part = h < 5 ? "Hello" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
  return first ? `${part}, ${first}.` : `${part}.`;
}

// One line about your grid under the greeting: the streak (only with the game layer on), or the start of it.
function subline(variant: Variant, showXp: boolean, streak?: number) {
  if (variant === "welcome") return "Your grid starts today.";
  if (showXp && streak && streak >= 2) return `${streak} days in a row.`;
  return null;
}

export function Splash() {
  const me = useMe();
  const fetching = useIsFetching();
  const root = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<{ variant: Variant; since: number } | null>(null);
  const [origin, setOrigin] = useState<{ col: number; row: number } | null>(null);
  const [minDone, setMinDone] = useState(false);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    // Read once per page load (effects can run twice in development, and the flag is cleared on the first run).
    if (started === null) {
      if (document.documentElement.hasAttribute("data-splash")) {
        let variant: Variant = "back";
        try {
          variant = sessionStorage.getItem(KEY) === "welcome" ? "welcome" : "back";
          sessionStorage.removeItem(KEY); // once: a reload goes straight to the page
        } catch {}
        started = { variant, since: Date.now() };
      } else started = false;
    }
    if (!started) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setState(started);
    const elapsed = Date.now() - started.since;
    const min = setTimeout(() => setMinDone(true), Math.max(0, (reduce ? 700 : MIN_SHOWN) - elapsed));
    const max = setTimeout(() => setLeaving(true), Math.max(0, MAX_SHOWN - elapsed));
    return () => {
      clearTimeout(min);
      clearTimeout(max);
    };
  }, []);

  // Snap the "g" to the field's grid, centred, sitting a little above the middle to leave room for the words.
  useLayoutEffect(() => {
    if (!state || !root.current) return;
    const { clientWidth: w, clientHeight: h } = root.current;
    const col = Math.floor((Math.floor(w / PITCH) - COLS) / 2);
    const row = Math.max(1, Math.round((h / 2 - (ROWS * PITCH) / 2 - 44) / PITCH));
    setOrigin({ col, row });
  }, [state]);

  // Leave once the drawing has finished and the page behind has its data.
  useEffect(() => {
    if (state && minDone && me.data && fetching === 0) setLeaving(true);
  }, [state, minDone, me.data, fetching]);

  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(() => document.documentElement.removeAttribute("data-splash"), LEAVE_MS);
    return () => clearTimeout(t);
  }, [leaving]);

  return (
    <div
      ref={root}
      className="gawi-splash fixed inset-0 z-[100] bg-background"
      data-leaving={leaving ? "" : undefined}
      role="status"
      aria-live="polite"
    >
      {/* The same field of squares as the sign-in page; the "g" grows out of its dots. */}
      <QuietField />
      {state && origin && (
        <>
          <svg aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full">
            {CELLS.map(({ r, c, order }) => (
              <rect
                key={`${r}-${c}`}
                x={(origin.col + c) * PITCH + (PITCH - SQUARE) / 2}
                y={(origin.row + r) * PITCH + (PITCH - SQUARE) / 2}
                width={SQUARE}
                height={SQUARE}
                rx={3.5}
                className="splash-square"
                style={
                  {
                    "--shade": `var(--cell-${SHADES[order] ?? 3})`,
                    animationDelay: leaving ? `${(STROKE.length - 1 - order) * 14}ms` : `${order * STEP}ms`,
                  } as React.CSSProperties
                }
              />
            ))}
          </svg>
          <div
            // Centred on the "g" (which sits on the grid), not on the screen, so the two line up.
            className="splash-words absolute grid w-[min(36rem,calc(100vw-3rem))] -translate-x-1/2 justify-items-center gap-2 text-center"
            style={{ top: (origin.row + ROWS) * PITCH + 30, left: (origin.col + COLS / 2) * PITCH }}
          >
            <span
              className="splash-rise font-semibold text-[26px] tracking-[-0.03em] sm:text-[30px]"
              style={{ animationDelay: `${DRAWN - 260}ms` }}
            >
              {greeting(state.variant, me.data?.user.name)}
            </span>
            <SplashLine variant={state.variant} />
          </div>
        </>
      )}
      <span className="sr-only">Opening Gawi</span>
    </div>
  );
}

// Its own component so the streak is only asked for while the splash is on screen (not on every page, signed out included).
function SplashLine({ variant }: { variant: Variant }) {
  const showXp = useShowXp();
  const streak = useProgress().data?.streak;
  const line = subline(variant, showXp, streak);
  if (!line) return null;
  return (
    <span className="splash-rise text-[15px] text-muted-foreground" style={{ animationDelay: `${DRAWN - 80}ms` }}>
      {line}
    </span>
  );
}
