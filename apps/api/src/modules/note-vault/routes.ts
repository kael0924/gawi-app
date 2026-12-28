import { passkeyInput, vaultInput, vaultPatch } from "@gawi/validation";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import { v } from "../../lib/validate.ts";
import { requireUser } from "../../middleware/auth.ts";
import type { AppEnv } from "../../types.ts";
import * as svc from "./service.ts";

const passkeyParam = z.object({ id: z.uuid() });

// No request logging here: the bodies are wrapped keys.
export const noteVaultRoutes = new Hono<AppEnv>()
  .use(requireUser)
  .get("/", async (c) => {
    const vault = await svc.getVault(c.var.db, c.var.user!.id);
    if (!vault) throw new HTTPException(404, { message: "Locked notes aren't set up yet" });
    return c.json(vault);
  })
  .post("/", v("json", vaultInput), async (c) =>
    c.json(await svc.createVault(c.var.db, c.var.user!.id, c.req.valid("json")), 201),
  )
  .patch("/", v("json", vaultPatch), async (c) => {
    try {
      const vault = await svc.patchVault(c.var.db, c.var.user!.id, c.req.valid("json"));
      if (!vault) throw new HTTPException(404, { message: "Locked notes aren't set up yet" });
      return c.json(vault);
    } catch (e) {
      // Thrown (not returned) so the typed client still sees the vault as PATCH's result.
      if (e instanceof svc.ConflictError)
        throw new HTTPException(409, {
          message: e.message,
          res: Response.json({ error: e.message, updatedAt: e.updatedAt }, { status: 409 }),
        });
      throw e;
    }
  })
  .post("/passkeys", v("json", passkeyInput), async (c) => {
    const row = await svc.addPasskey(c.var.db, c.var.user!.id, c.req.valid("json"));
    if (!row) throw new HTTPException(404, { message: "Locked notes aren't set up yet" });
    return c.json(row, 201);
  })
  .post("/passkeys/:id/used", v("param", passkeyParam), async (c) => {
    if (!(await svc.markPasskeyUsed(c.var.db, c.var.user!.id, c.req.valid("param").id)))
      throw new HTTPException(404, { message: "Device not found" });
    return c.body(null, 204);
  })
  .delete("/passkeys/:id", v("param", passkeyParam), async (c) => {
    if (!(await svc.removePasskey(c.var.db, c.var.user!.id, c.req.valid("param").id)))
      throw new HTTPException(404, { message: "Device not found" });
    return c.body(null, 204);
  })
  .delete("/", async (c) => {
    await svc.resetVault(c.var.db, c.var.user!.id);
    return c.body(null, 204);
  });
