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
};

// Mirrors docs/design/gawi-proposal/cshell.js NAV.
export const NAV: { group: string; items: NavItem[] }[] = [
  {
    group: "Overview",
    items: [
      { slug: "today", label: "Today", icon: House },
      { slug: "progress", label: "Progress", icon: Trophy },
      { slug: "review", label: "Review", icon: ChartColumn },
    ],
  },
  {
    group: "Track",
    items: [
      { slug: "trackers", label: "Trackers", icon: Target, personalOnly: true },
      { slug: "food", label: "Food", icon: Utensils, personalOnly: true },
    ],
  },
  {
    group: "Plan",
    items: [
      { slug: "goals", label: "Goals", icon: Flag },
      { slug: "tasks", label: "Tasks", icon: ListTodo },
      { slug: "calendar", label: "Calendar", icon: CalendarDays },
    ],
  },
  { group: "Money", items: [{ slug: "money", label: "Money", icon: Wallet }] },
  {
    group: "Write",
    items: [
      { slug: "notes", label: "Notes", icon: StickyNote },
      { slug: "diary", label: "Diary", icon: BookOpen, personalOnly: true },
    ],
  },
];

export const ALL_ITEMS = NAV.flatMap((g) => g.items);
export const findItem = (slug: string) => ALL_ITEMS.find((i) => i.slug === slug);
