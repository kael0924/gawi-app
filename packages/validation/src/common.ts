import { z } from "zod";

/** Calendar date in the user's timezone, YYYY-MM-DD. */
export const localDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
export const uuidSchema = z.uuid();
export const idParam = z.object({ id: z.uuid() });
