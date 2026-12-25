/** "Edited 5 min ago", "Edited yesterday", "Edited Dec 20" — with "by Paolo" in shared workspaces. */
export function editedText(iso: string, by?: string | null) {
  return `Edited ${relativeTime(iso)}${by ? ` by ${by.split(" ")[0]}` : ""}`;
}

export function relativeTime(iso: string) {
  const d = new Date(iso);
  const mins = Math.round((Date.now() - d.getTime()) / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  if (sameDay) return `today, ${time}`;
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return `yesterday, ${time}`;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}),
  });
}

/** Short skeleton lines shown on each template card (the shape of the note you'll get). */
export const TEMPLATE_SHAPES: Record<string, string[]> = {
  blank: [],
  meeting: ["Attendees", "Agenda", "Decisions", "Action items"],
  recipe: ["Ingredients", "Steps", "Notes"],
  trip: ["Dates and budget", "Bookings", "Itinerary", "Packing"],
};
