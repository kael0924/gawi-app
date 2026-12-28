import { z } from "zod";

/** Tiptap JSON is checked loosely here (size); the API sanitises the structure node by node. */
export const tiptapDoc = z
  .object({ type: z.literal("doc"), content: z.array(z.unknown()).max(5000).optional() })
  .refine((d) => JSON.stringify(d).length <= 300_000, "This note is too long (300 KB max)");

const tagName = z.string().trim().min(1).max(30);

/** Longest ciphertext (base64) a locked note may store: a 300 KB doc, base64 overhead (~1.37x) and a margin. */
export const NOTE_CIPHER_MAX = 450_000;
const TOO_LONG = "This locked note is too long to save. Split it into two notes.";
const base64 = /^[A-Za-z0-9+/]+={0,2}$/;
const cipherField = z.string().max(NOTE_CIPHER_MAX, TOO_LONG).regex(base64, "Invalid encrypted data");
/** AES-GCM nonce: 12 bytes is exactly 16 base64 characters. */
const ivField = z.string().length(16, "Invalid encrypted data").regex(base64, "Invalid encrypted data");
const keyVersionField = z.number().int().min(1);

/** What the server stores for a locked note body. It can't read it; it only checks shape and size. */
export const sealedInput = z.object({ cipher: cipherField, iv: ivField, keyVersion: keyVersionField });

/**
 * Locking a note: the sealed body plus the updatedAt the client last saw. Locking wipes the plain body, so a lock
 * from a device holding an old copy is refused (409) instead of sealing that copy over newer text.
 */
export const lockInput = sealedInput.extend({ expectedUpdatedAt: z.iso.datetime() });

export const noteInput = z
  .object({
    /** Only for a locked note: the id is bound into the ciphertext, so the client picks it. */
    id: z.uuid().optional(),
    title: z.string().trim().max(200).optional(),
    content: tiptapDoc.optional(),
    templateId: z.enum(["blank", "meeting", "recipe", "trip"]).optional(),
    tags: z.array(tagName).max(20).optional(),
    locked: z.literal(true).optional(),
    cipher: cipherField.optional(),
    iv: ivField.optional(),
    keyVersion: keyVersionField.optional(),
  })
  .superRefine((n, ctx) => {
    if (n.locked) {
      for (const k of ["id", "cipher", "iv", "keyVersion"] as const) {
        if (n[k] === undefined) ctx.addIssue({ code: "custom", path: [k], message: "Required for a locked note" });
      }
      if (n.content !== undefined || n.templateId !== undefined) {
        ctx.addIssue({ code: "custom", path: ["content"], message: "A locked note can't send plain content" });
      }
    } else if (n.cipher !== undefined || n.iv !== undefined || n.keyVersion !== undefined || n.id !== undefined) {
      ctx.addIssue({ code: "custom", path: ["locked"], message: "Encrypted fields need locked: true" });
    }
  });

export const noteUpdate = z
  .object({
    title: z.string().trim().max(200).optional(),
    content: tiptapDoc.optional(),
    pinned: z.boolean().optional(),
    tags: z.array(tagName).max(20).optional(),
    cipher: cipherField.optional(),
    iv: ivField.optional(),
    /** updated_at the client last saw. Ciphertext can't be merged, so a stale write is refused (409). */
    expectedUpdatedAt: z.iso.datetime().optional(),
  })
  .superRefine((n, ctx) => {
    if ((n.cipher === undefined) !== (n.iv === undefined)) {
      ctx.addIssue({ code: "custom", path: ["iv"], message: "cipher and iv go together" });
    }
    if (n.cipher !== undefined && n.content !== undefined) {
      ctx.addIssue({ code: "custom", path: ["content"], message: "Send either content or cipher, not both" });
    }
    if (n.cipher !== undefined && n.expectedUpdatedAt === undefined) {
      ctx.addIssue({ code: "custom", path: ["expectedUpdatedAt"], message: "expectedUpdatedAt is required" });
    }
  });

/**
 * Unlocking a note permanently: the browser decrypts and sends the plain doc back, with the updatedAt it decrypted.
 * A stale one is refused (409), so an old copy never replaces newer encrypted text.
 */
export const noteUnlock = z.object({ content: tiptapDoc, expectedUpdatedAt: z.iso.datetime() });

const b64Blob = (max: number) => z.string().min(1).max(max).regex(base64, "Invalid encrypted data");

/** The vault blob from notes-core. Wrapped keys are small (key + GCM tag + iv); the caps are generous. */
const vaultBase = z.object({
  kdf: z.enum(["argon2id", "pbkdf2-sha256"]),
  kdfParams: z.discriminatedUnion("kdf", [
    z.object({
      kdf: z.literal("argon2id"),
      m: z.number().int().min(8).max(1_048_576),
      t: z.number().int().min(1).max(100),
      p: z.number().int().min(1).max(16),
    }),
    z.object({ kdf: z.literal("pbkdf2-sha256"), iterations: z.number().int().min(1000).max(10_000_000) }),
  ]),
  salt: b64Blob(256),
  wrappedByPassphrase: b64Blob(1024),
  recoverySalt: b64Blob(256).nullable(),
  wrappedByRecovery: b64Blob(1024).nullable(),
});
const kdfMatches = (v: { kdf?: string; kdfParams?: { kdf: string } }) =>
  v.kdf === undefined || v.kdfParams === undefined || v.kdfParams.kdf === v.kdf;
const recoveryPaired = (v: { recoverySalt?: string | null; wrappedByRecovery?: string | null }) =>
  v.recoverySalt === undefined ||
  v.wrappedByRecovery === undefined ||
  (v.recoverySalt === null) === (v.wrappedByRecovery === null);

export const vaultInput = vaultBase
  .refine(kdfMatches, { path: ["kdfParams"], message: "kdfParams must match kdf" })
  .refine(recoveryPaired, { path: ["recoverySalt"], message: "recoverySalt and wrappedByRecovery go together" });

/** Change the passphrase wrap and/or the recovery fields. The current updatedAt guards against lost updates. */
export const vaultPatch = vaultBase
  .partial()
  .extend({ expectedUpdatedAt: z.iso.datetime() })
  .refine((v) => Object.keys(v).some((k) => k !== "expectedUpdatedAt" && v[k as keyof typeof v] !== undefined), {
    message: "Nothing to change",
  })
  .refine(kdfMatches, { path: ["kdfParams"], message: "kdfParams must match kdf" })
  .refine(recoveryPaired, { path: ["recoverySalt"], message: "recoverySalt and wrappedByRecovery go together" });

const base64Of32Bytes = z.string().length(44, "Invalid encrypted data").regex(base64, "Invalid encrypted data");

/** One device's fingerprint unlock: the PRF salt and the notes key wrapped by the PRF-derived key. */
export const passkeyInput = z
  .object({
    credentialId: z
      .string()
      .min(16)
      .max(1024)
      .regex(/^[A-Za-z0-9_-]+$/, "Invalid credential"),
    name: z.string().trim().min(1, "Name this device").max(60, "Up to 60 characters"),
    prfSalt: base64Of32Bytes,
    wrappedByPasskey: b64Blob(200),
    keyVersion: keyVersionField,
    transports: z.array(z.enum(["usb", "nfc", "ble", "internal", "hybrid", "smart-card"])).max(6),
  })
  .strict();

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
