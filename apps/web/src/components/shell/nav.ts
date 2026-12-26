import type { GawiIconName } from "@/components/brand/gawi-icon";

export type NavItem = {
  slug: string;
  label: string;
  icon: GawiIconName;
  /** Health, nutrition and diary exist only in the personal workspace (PLAN §5). */
  personalOnly?: boolean;
};

// Mirrors docs/design/gawi-proposal/cshell.js NAV.
export const NAV: { group: string; items: NavItem[] }[] = [
  {
    group: "Overview",
    items: [
      { slug: "today", label: "Today", icon: "today" },
      { slug: "progress", label: "Progress", icon: "progress" },
      { slug: "review", label: "Review", icon: "review" },
    ],
  },
  {
    group: "Track",
    items: [
      { slug: "trackers", label: "Trackers", icon: "trackers", personalOnly: true },
      { slug: "food", label: "Food", icon: "food", personalOnly: true },
    ],
  },
  {
    group: "Plan",
    items: [
      { slug: "goals", label: "Goals", icon: "goals" },
      { slug: "tasks", label: "Tasks", icon: "tasks" },
      { slug: "calendar", label: "Calendar", icon: "calendar" },
    ],
  },
  { group: "Money", items: [{ slug: "money", label: "Money", icon: "money" }] },
  {
    group: "Write",
    items: [
      { slug: "notes", label: "Notes", icon: "notes" },
      { slug: "diary", label: "Diary", icon: "diary", personalOnly: true },
    ],
  },
];

export const ALL_ITEMS = NAV.flatMap((g) => g.items);
export const findItem = (slug: string) => ALL_ITEMS.find((i) => i.slug === slug);
