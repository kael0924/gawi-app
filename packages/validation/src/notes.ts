import { z } from "zod";

/** Tiptap JSON is checked loosely here (size); the API sanitises the structure node by node. */
export const tiptapDoc = z
  .object({ type: z.literal("doc"), content: z.array(z.unknown()).max(5000).optional() })
  .refine((d) => JSON.stringify(d).length <= 300_000, "This note is too long (300 KB max)");

const tagName = z.string().trim().min(1).max(30);

export const noteInput = z.object({
  title: z.string().trim().max(200).optional(),
  content: tiptapDoc.optional(),
  templateId: z.enum(["blank", "meeting", "recipe", "trip"]).optional(),
  tags: z.array(tagName).max(20).optional(),
});
export const noteUpdate = z.object({
  title: z.string().trim().max(200).optional(),
  content: tiptapDoc.optional(),
  pinned: z.boolean().optional(),
  tags: z.array(tagName).max(20).optional(),
});
export const noteQuery = z.object({
  q: z.string().trim().max(100).optional(),
  tag: z.uuid().optional(),
  sort: z.enum(["updated", "created", "title"]).default("updated"),
});
export const tagRename = z.object({ name: tagName });
export const tagMerge = z.object({ into: z.uuid() });

const p = (text?: string) => ({ type: "paragraph", ...(text ? { content: [{ type: "text", text }] } : {}) });
const h = (text: string) => ({ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text }] });
const tasks = (...items: string[]) => ({
  type: "taskList",
  content: items.map((t) => ({ type: "taskItem", attrs: { checked: false }, content: [p(t)] })),
});
const bullets = (...items: string[]) => ({
  type: "bulletList",
  content: items.map((t) => ({ type: "listItem", content: [p(t)] })),
});

/** Starting points for a new note. Plain content, not a separate feature. */
export const NOTE_TEMPLATES = {
  blank: { name: "Blank", title: "", content: { type: "doc" as const, content: [p()] } },
  meeting: {
    name: "Meeting",
    title: "Meeting notes",
    content: {
      type: "doc" as const,
      content: [
        h("Attendees"),
        bullets(""),
        h("Agenda"),
        bullets(""),
        h("Decisions"),
        p(),
        h("Action items"),
        tasks(""),
      ],
    },
  },
  recipe: {
    name: "Recipe",
    title: "Recipe",
    content: {
      type: "doc" as const,
      content: [
        h("Ingredients"),
        bullets(""),
        h("Steps"),
        { type: "orderedList", content: [{ type: "listItem", content: [p()] }] },
        h("Notes"),
        p(),
      ],
    },
  },
  trip: {
    name: "Trip plan",
    title: "Trip plan",
    content: {
      type: "doc" as const,
      content: [
        h("Dates and budget"),
        p(),
        h("Bookings"),
        tasks("Flights", "Hotel"),
        h("Itinerary"),
        bullets("Day 1"),
        h("Packing"),
        tasks(""),
      ],
    },
  },
};

export type NoteInput = z.input<typeof noteInput>;
export type NoteUpdate = z.input<typeof noteUpdate>;
