import {
  idParam,
  noteInput,
  noteQuery,
  noteUnlock,
  noteUpdate,
  sealedInput,
  tagMerge,
  tagRename,
} from "@gawi/validation";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { ctxOf, notFound } from "../../lib/ctx.ts";
import { v } from "../../lib/validate.ts";
import { requireWorkspace } from "../../middleware/auth.ts";
import type { AppEnv } from "../../types.ts";
import { dropAttachments } from "../files/service.ts";
import * as svc from "./service.ts";

// Notes live in personal and shared workspaces; viewers read, members and up write.
const read = requireWorkspace();
const write = requireWorkspace({ minRole: "member" });
// Locked notes are personal only: the key belongs to one person. No request logging on these routes.
const personal = requireWorkspace({ personalOnly: true, minRole: "member" });
const PERSONAL_ONLY = "This is only available in your personal workspace";

export const noteRoutes = new Hono<AppEnv>()
  .get("/", read, v("query", noteQuery), async (c) => c.json(await svc.listNotes(ctxOf(c), c.req.valid("query"))))
  .post("/", write, v("json", noteInput), async (c) => {
    const input = c.req.valid("json");
    const w = c.var.workspace;
    // Same rule as the `personal` middleware, applied only to locked notes so shared workspaces keep plain notes.
    if (input.locked && (w.kind !== "personal" || w.role.trim() !== "owner"))
      throw new HTTPException(403, { message: PERSONAL_ONLY });
    return c.json(await svc.createNote(ctxOf(c), input), 201);
  })
  .get("/:id", read, v("param", idParam), async (c) => {
    const note = await svc.getNote(ctxOf(c), c.req.valid("param").id);
    if (!note) throw notFound("Note not found");
    return c.json(note);
  })
  .get("/:id/export", read, v("param", idParam), async (c) => {
    const out = await svc.exportMarkdown(ctxOf(c), c.req.valid("param").id);
    if (!out) throw notFound("Note not found");
    const file =
      (out.title || "note")
        .replace(/[^\w\- ]+/g, "")
        .trim()
        .slice(0, 80) || "note";
    return c.body(out.markdown, 200, {
      "content-type": "text/markdown; charset=utf-8",
      "content-disposition": `attachment; filename="${file}.md"`,
    });
  })
  .patch("/:id", write, v("param", idParam), v("json", noteUpdate), async (c) => {
    const note = await svc.updateNote(ctxOf(c), c.req.valid("param").id, c.req.valid("json"));
    if (!note) throw notFound("Note not found");
    return c.json(note);
  })
  .post("/:id/lock", personal, v("param", idParam), v("json", sealedInput), async (c) => {
    const note = await svc.lockNote(ctxOf(c), c.req.valid("param").id, c.req.valid("json"));
    if (!note) throw notFound("Note not found");
    return c.json(note);
  })
  .post("/:id/unlock", personal, v("param", idParam), v("json", noteUnlock), async (c) => {
    const note = await svc.unlockNote(ctxOf(c), c.req.valid("param").id, c.req.valid("json").content);
    if (!note) throw notFound("Note not found");
    return c.json(note);
  })
  .delete("/:id", write, v("param", idParam), async (c) => {
    const { id } = c.req.valid("param");
    if (!(await svc.deleteNote(ctxOf(c), id))) throw notFound("Note not found");
    await dropAttachments(c.var.db, c.var.workspace.id, "note", [id]);
    return c.body(null, 204);
  });

export const noteTagRoutes = new Hono<AppEnv>()
  .get("/", read, async (c) => c.json(await svc.listTags(ctxOf(c))))
  .patch("/:id", write, v("param", idParam), v("json", tagRename), async (c) => {
    const tag = await svc.renameTag(ctxOf(c), c.req.valid("param").id, c.req.valid("json").name);
    if (!tag) throw notFound("Tag not found");
    return c.json(tag);
  })
  .post("/:id/merge", write, v("param", idParam), v("json", tagMerge), async (c) => {
    if (!(await svc.mergeTag(ctxOf(c), c.req.valid("param").id, c.req.valid("json").into)))
      throw notFound("Tag not found");
    return c.body(null, 204);
  })
  .delete("/:id", write, v("param", idParam), async (c) => {
    if (!(await svc.deleteTag(ctxOf(c), c.req.valid("param").id))) throw notFound("Tag not found");
    return c.body(null, 204);
  });
