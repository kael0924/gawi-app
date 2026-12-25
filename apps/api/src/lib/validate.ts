import { zValidator } from "@hono/zod-validator";
import { HTTPException } from "hono/http-exception";
import type { ZodType } from "zod";

type Target = "json" | "query" | "param";
/** zod-validator that answers 400 with the first problem in plain words. */
export const v = <T extends ZodType, K extends Target>(target: K, schema: T) =>
  zValidator(target, schema, (r) => {
    if (!r.success) {
      const i = r.error.issues[0];
      throw new HTTPException(400, { message: i ? `${i.path.join(".") || "input"}: ${i.message}` : "Invalid input" });
    }
  });
