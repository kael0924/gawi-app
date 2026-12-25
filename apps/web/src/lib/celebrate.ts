"use client";
import confetti from "canvas-confetti";

/**
 * A short burst when one of your own goals finishes (PLAN: squares and circles, never stars; reduced motion
 * respected). Colours come from the app's own meaning colours, not the library's default palette.
 * Settings → Game & celebrations can switch it off; every caller goes through here, so all of them obey.
 */
let fire: confetti.CreateTypes | null = null;
let enabled = true;

export function setCelebrations(on: boolean) {
  enabled = on;
}

export function celebrate() {
  if (typeof window === "undefined" || !enabled) return;
  // Our own instance on the main thread: the default one draws in a blob: worker, which the CSP blocks.
  fire ??= confetti.create(undefined, { resize: true, useWorker: false });
  const css = getComputedStyle(document.documentElement);
  const colors = ["--brand", "--xp", "--ok", "--d-water"]
    .map((v) => css.getPropertyValue(v).trim())
    .filter((c) => c.startsWith("#"));
  void fire({
    particleCount: 70,
    spread: 70,
    startVelocity: 38,
    ticks: 160,
    origin: { y: 0.35 },
    shapes: ["square", "circle"],
    colors: colors.length ? colors : undefined,
    scalar: 0.9,
    disableForReducedMotion: true,
  });
}
