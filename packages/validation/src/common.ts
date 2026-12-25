import { z } from "zod";

/** Calendar date in the user's timezone, YYYY-MM-DD. */
/** Years 1900-2199 only: keeps date maths (repeat expansion, ranges) bounded. */
export const localDateSchema = z
  .string()
  .regex(/^(19|20|21)\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, "Use YYYY-MM-DD")
  .refine((d) => new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d, "Not a real date");
export const uuidSchema = z.uuid();
export const idParam = z.object({ id: z.uuid() });
