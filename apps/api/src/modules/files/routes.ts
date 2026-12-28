import { attachQuery, idParam } from "@gawi/validation";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { openFile } from "../../lib/files.ts";
import { v } from "../../lib/validate.ts";
import { requireUser, requireWorkspace } from "../../middleware/auth.ts";
import { uploadLimit } from "../../middleware/security.ts";
import type { AppEnv } from "../../types.ts";
import * as svc from "./service.ts";

const read = requireWorkspace();
const write = requireWorkspace({ minRole: "member" });
const admin = requireWorkspace({ minRole: "admin" });

async function fileField(c: { req: { parseBody: () => Promise<Record<string, unknown>> } }) {
  const body = await c.req.parseBody().catch(() => {
    throw new HTTPException(400, { message: "Send the file as a form upload" });
  });
  return body.file;
}

/** Photos and PDFs on notes, diary days and tasks; the workspace picture. Under /api/w/:workspaceId/files. */
export const fileRoutes = new Hono<AppEnv>()
  .get("/", read, v("query", attachQuery), async (c) => {
    const { target, id } = c.req.valid("query");
    return c.json(await svc.listAttachments(c.var.db, c.var.workspace.id, target, id));
  })
  .post("/", write, uploadLimit, v("query", attachQuery), async (c) => {
    const { target, id } = c.req.valid("query");
    const ws = c.var.workspace.id;
    if (!(await svc.targetExists(c.var.db, ws, target, id)))
      throw new HTTPException(404, { message: "That item isn't here any more" });
    if (target === "note" && (await svc.isLockedNote(c.var.db, ws, id)))
      throw new HTTPException(409, { message: "Locked notes can't have photos or files yet." });
    const row = await svc.saveUpload(c.var.db, {
      userId: c.var.user!.id,
      workspaceId: ws,
      purpose: "attachment",
      target: { type: target, id },
      file: await fileField(c),
    });
    return c.json(svc.fileView(row), 201);
  })
  // Before /:id, so "image" isn't read as a file id.
  .post("/image", admin, uploadLimit, async (c) => {
    const url = await svc.setWorkspaceImage(c.var.db, c.var.user!.id, c.var.workspace.id, await fileField(c));
    return c.json({ logo: url });
  })
  .delete("/image", admin, async (c) => {
    await svc.setWorkspaceImage(c.var.db, c.var.user!.id, c.var.workspace.id, null);
    return c.body(null, 204);
  })
  .delete("/:id", write, v("param", idParam), async (c) => {
    if (!(await svc.deleteAttachment(c.var.db, c.var.workspace.id, c.req.valid("param").id)))
      throw new HTTPException(404, { message: "File not found" });
    return c.body(null, 204);
  });

/** Your own picture. Under /api/me/avatar. */
export const avatarRoutes = new Hono<AppEnv>()
  .use(requireUser)
  .post("/", uploadLimit, async (c) =>
    c.json({ image: await svc.setAvatar(c.var.db, c.var.user!.id, await fileField(c)) }),
  )
  .delete("/", async (c) => {
    await svc.setAvatar(c.var.db, c.var.user!.id, null);
    return c.body(null, 204);
  });

/**
 * Every file is served from here, after an access check: never a direct storage URL. Sandboxed and nosniff so a
 * file can't run as a page; PDFs download instead of opening inside Gawi.
 */
export const serveRoutes = new Hono<AppEnv>().use(requireUser).get("/:id", v("param", idParam), async (c) => {
  const f = await svc.findReadable(c.var.db, c.var.user!.id, c.req.valid("param").id);
  // Same answer for "missing" and "not yours", so ids can't be probed.
  if (!f) throw new HTTPException(404, { message: "File not found" });
  const stream = await openFile(f.pathname);
  if (!stream) throw new HTTPException(404, { message: "File not found" });
  const pdf = f.contentType === "application/pdf";
  return c.body(stream, 200, {
    "content-type": f.contentType,
    "content-length": String(f.size),
    "content-disposition": `${pdf ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(f.name)}`,
    "cache-control": "private, max-age=86400, immutable",
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    "cross-origin-resource-policy": "same-origin",
  });
});
