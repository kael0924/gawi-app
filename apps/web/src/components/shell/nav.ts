import {
  BookOpen,
  CalendarDays,
  ChartColumn,
  Flag,
  House,
  ListTodo,
  type LucideIcon,
  StickyNote,
  Target,
  Trophy,
  Utensils,
  Wallet,
} from "lucide-react";

export type NavItem = {
  slug: string;
  label: string;
  icon: LucideIcon;
  /** Health, nutrition and diary exist only in the personal workspace (PLAN §5). */
  personalOnly?: boolean;
  /** Which phase builds the page. */
  phase: "1a" | "1b";
  /** Has its own route (no placeholder). */
  built?: boolean;
};

// Mirrors docs/design/gawi-proposal/cshell.js NAV.
export const NAV: { group: string; items: NavItem[] }[] = [
  {
    group: "Overview",
    items: [
      { slug: "today", label: "Today", icon: House, phase: "1a" },
      { slug: "progress", label: "Progress", icon: Trophy, phase: "1b", built: true },
      { slug: "review", label: "Review", icon: ChartColumn, phase: "1b", built: true },
    ],
  },
  {
    group: "Track",
    items: [
      { slug: "trackers", label: "Trackers", icon: Target, personalOnly: true, phase: "1b", built: true },
      { slug: "food", label: "Food", icon: Utensils, personalOnly: true, phase: "1b", built: true },
    ],
  },
  {
    group: "Plan",
    items: [
      { slug: "goals", label: "Goals", icon: Flag, phase: "1b", built: true },
      { slug: "tasks", label: "Tasks", icon: ListTodo, phase: "1b", built: true },
      { slug: "calendar", label: "Calendar", icon: CalendarDays, phase: "1b", built: true },
    ],
  },
  { group: "Money", items: [{ slug: "money", label: "Money", icon: Wallet, phase: "1b", built: true }] },
  {
    group: "Write",
    items: [
      { slug: "notes", label: "Notes", icon: StickyNote, phase: "1b", built: true },
      { slug: "diary", label: "Diary", icon: BookOpen, personalOnly: true, phase: "1b", built: true },
    ],
  },
];

export const ALL_ITEMS = NAV.flatMap((g) => g.items);
export const findItem = (slug: string) => ALL_ITEMS.find((i) => i.slug === slug);
