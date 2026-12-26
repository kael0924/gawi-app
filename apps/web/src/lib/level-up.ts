"use client";

/** A level reached, announced by useXpFeedback and shown once by <LevelUpDialog /> in the app layout. */
export type LevelUp = { level: number; totalXp: number; next: number };

const listeners = new Set<(l: LevelUp) => void>();

export function announceLevelUp(l: LevelUp) {
  for (const fn of listeners) fn(l);
}

export function onLevelUp(fn: (l: LevelUp) => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
