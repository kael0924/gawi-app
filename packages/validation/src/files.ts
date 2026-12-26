import { z } from "zod";

/** What can be uploaded. SVG and HTML are never accepted (they can carry script). */
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const FILE_TYPES = [...IMAGE_TYPES, "application/pdf"] as const;
export type FileType = (typeof FILE_TYPES)[number];

/** Vercel caps a request at 4.5 MB; images are shrunk in the browser first, so this mostly limits PDFs. */
export const MAX_FILE_BYTES = 4 * 1024 * 1024;
/** Per person, across everything they uploaded. */
export const MAX_STORAGE_BYTES = 200 * 1024 * 1024;
/** Per note, diary day or task. */
export const MAX_FILES_PER_ITEM = 20;

export const ATTACH_TARGETS = ["note", "diary", "task"] as const;
export type AttachTarget = (typeof ATTACH_TARGETS)[number];

export const attachQuery = z.object({
  target: z.enum(ATTACH_TARGETS),
  id: z.string().uuid(),
});
