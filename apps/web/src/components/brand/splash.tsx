"use client";
// The moment between signing in (or finishing onboarding) and the home page: the Gawi "g" draws itself square by
// square while Today loads behind it. Shown once per sign-in, never on ordinary navigation or reloads.
//
// How it avoids a flash of the app: the page that signs you in calls queueSplash() before its full-page redirect.
// SPLASH_SCRIPT (inlined in <head> by the root layout) sees the flag before first paint and sets html[data-splash],
// which CSS uses to show the splash markup that AppShell always renders. The component below then waits for the
// drawing and for Today's data, fades out, and clears both.
import { useIsFetching } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useMe } from "@/lib/api";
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
export const SPLASH_SCRIPT = `try{var k="${KEY}",p=location.pathname;if(sessionStorage.getItem(k)){if(/^\\/(sign-in|sign-up|two-factor|forgot-password|reset-password|welcome)/.test(p))sessionStorage.removeItem(k);else document.documentElement.setAttribute("data-splash","")}}catch(e){}`;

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
const SHADES = ["#26a641", "#39d353", "#4ae168", "#39d353", "#26a641", "#0e4429", "#26a641", "#39d353"];
const S = 7.2;
const GAP = 1.5;
const OX = (64 - (5 * S + 4 * GAP)) / 2;
const OY = (64 - (7 * S + 6 * GAP)) / 2;
const CELLS = MARK_SHAPE.flatMap((row, r) =>
  [...row].flatMap((ch, c) => (ch === "X" ? [{ r, c, order: STROKE.indexOf(`${r},${c}`) }] : [])),
);
const STEP = 45; // ms between squares
const DRAWN = (STROKE.length - 1) * STEP + 420;
const MIN_SHOWN = DRAWN + 450;
const MAX_SHOWN = 3200;

let started: { variant: Variant; since: number } | false | null = null;

function greeting(variant: Variant, name?: string | null) {
  const first = name?.trim().split(/\s+/)[0];
  if (variant === "welcome") return first ? `All set, ${first}.` : "All set.";
  const h = new Date().getHours();
  const part = h < 5 ? "Hello" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
  return first ? `${part}, ${first}.` : `${part}.`;
}

export function Splash() {
  const me = useMe();
  const fetching = useIsFetching();
  const [state, setState] = useState<{ variant: Variant; since: number } | null>(null);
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

  // Leave once the drawing has finished and the page behind has its data.
  useEffect(() => {
    if (state && minDone && me.data && fetching === 0) setLeaving(true);
  }, [state, minDone, me.data, fetching]);

  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(() => document.documentElement.removeAttribute("data-splash"), 380);
    return () => clearTimeout(t);
  }, [leaving]);

  return (
    <div
      className="gawi-splash fixed inset-0 z-[100] place-items-center bg-background"
      data-leaving={leaving ? "" : undefined}
      role="status"
      aria-live="polite"
    >
      {/* The same field of squares as the sign-in page, so signing in flows straight into this. */}
      <QuietField />
      <div className="relative grid justify-items-center gap-6">
        <span className="splash-tile grid size-24 place-items-center rounded-[22px] bg-[#18181b] shadow-[inset_0_0_0_1px_rgba(255,255,255,.1),0_24px_60px_-30px_rgba(0,0,0,.5)]">
          <svg viewBox="0 0 64 64" width={76} height={76} aria-hidden="true">
            {CELLS.map(({ r, c, order }) => (
              <rect
                key={`${r}-${c}`}
                x={+(OX + c * (S + GAP)).toFixed(2)}
                y={+(OY + r * (S + GAP)).toFixed(2)}
                width={S}
                height={S}
                rx={1.6}
                className="splash-cell"
                fill={SHADES[order % SHADES.length]}
                style={{ animationDelay: `${order * STEP}ms` }}
              />
            ))}
          </svg>
        </span>
        <div className="grid justify-items-center gap-1.5">
          <span
            className="splash-rise font-semibold text-[28px] tracking-[-0.045em]"
            style={{ animationDelay: `${DRAWN - 300}ms` }}
          >
            gawi
          </span>
          {state && (
            <span className="splash-rise text-muted-foreground" style={{ animationDelay: `${DRAWN - 100}ms` }}>
              {greeting(state.variant, me.data?.user.name)}
            </span>
          )}
        </div>
      </div>
      <span className="sr-only">Opening Gawi</span>
    </div>
  );
}
