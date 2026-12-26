/**
 * File storage. Production keeps bytes in a private Vercel Blob store (BLOB_READ_WRITE_TOKEN, set by connecting
 * the "gawi-files" store); development and tests write to a folder instead (.dev/files at the repo root, or
 * FILES_DIR), the same way the dev mailer writes .dev/mail.jsonl. Nothing here checks who may see a file: callers
 * do that from the `files` table before reading.
 */
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { FILE_TYPES, type FileType } from "@gawi/validation";
import { del, get, put } from "@vercel/blob";
import { HTTPException } from "hono/http-exception";

const DEV_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../../../../.dev/files");
const dir = () => process.env.FILES_DIR ?? DEV_DIR;
const blobOn = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN);

function checkReady() {
  // A serverless disk is wiped between requests: refuse rather than lose people's photos.
  if (!blobOn() && process.env.NODE_ENV === "production")
    throw new HTTPException(503, { message: "File storage isn't set up yet" });
}

/** Local path for a pathname, refusing anything that would step outside the folder. */
function localPath(pathname: string) {
  const root = dir();
  const p = resolve(root, pathname);
  if (!p.startsWith(root + sep)) throw new Error("Bad file path");
  return p;
}

export async function storeFile(pathname: string, bytes: Uint8Array, contentType: FileType) {
  checkReady();
  if (blobOn()) {
    await put(pathname, Buffer.from(bytes), { access: "private", contentType, addRandomSuffix: false });
    return;
  }
  const p = localPath(pathname);
  await mkdir(dirname(p), { recursive: true });
  await writeFile(p, bytes);
}

/** The file's bytes as a stream, or null when it's gone. */
export async function openFile(pathname: string): Promise<ReadableStream<Uint8Array> | null> {
  if (blobOn()) {
    const r = await get(pathname, { access: "private" });
    return r?.statusCode === 200 ? r.stream : null;
  }
  try {
    const buf = await readFile(localPath(pathname));
    return new Blob([buf]).stream();
  } catch {
    return null;
  }
}

/** Best effort: a file that fails to delete is logged, never blocks deleting the thing it belonged to. */
export async function removeFiles(pathnames: string[]) {
  if (!pathnames.length) return;
  try {
    if (blobOn()) await del(pathnames);
    else await Promise.all(pathnames.map((p) => rm(localPath(p), { force: true })));
  } catch (e) {
    console.error("[files] delete failed:", (e as Error).message);
  }
}

/** What the file really is, from its first bytes. The browser's claimed type and the name don't count. */
export function sniff(bytes: Uint8Array): FileType | null {
  const b = (i: number) => bytes[i] ?? -1;
  const ascii = (from: number, s: string) => [...s].every((ch, i) => b(from + i) === ch.charCodeAt(0));
  if (b(0) === 0xff && b(1) === 0xd8 && b(2) === 0xff) return "image/jpeg";
  if ([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b(i) === v)) return "image/png";
  if (ascii(0, "RIFF") && ascii(8, "WEBP")) return "image/webp";
  if (ascii(0, "%PDF-")) return "application/pdf";
  return null;
}

export const isFileType = (t: string): t is FileType => (FILE_TYPES as readonly string[]).includes(t);

/** A display name: no folders, no control or bidi characters, at most 120 characters. */
export function cleanFileName(raw: string | undefined, type: FileType) {
  const base = (raw ?? "").split(/[\\/]/).pop() ?? "";
  const name = base
    .normalize("NFC")
    .replace(/[\p{Cc}\p{Cf}]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
  if (name) return name;
  return type === "application/pdf" ? "Document.pdf" : "Photo";
}
