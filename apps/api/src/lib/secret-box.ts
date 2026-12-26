import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

/**
 * Encrypts small secrets (people's own API keys) for storage. AES-256-GCM with a key derived from AI_KEY_SECRET,
 * which lives only in the server's environment. The owner's id is bound in as associated data, so a stored value
 * copied onto another row won't open. Changing AI_KEY_SECRET makes every stored value unreadable (people then
 * add their key again), so it must stay fixed once set.
 */
const VERSION = "v1";

export const boxReady = () => {
  try {
    return masterKey().length === 32;
  } catch {
    return false;
  }
};

function masterKey(): Buffer {
  const raw = process.env.AI_KEY_SECRET ?? "";
  const bytes = Buffer.from(raw, "base64");
  if (bytes.length < 32) throw new Error("AI_KEY_SECRET must be at least 32 random bytes, base64");
  return Buffer.from(hkdfSync("sha256", bytes, Buffer.alloc(0), "gawi user ai key v1", 32));
}

export function seal(plain: string, ownerId: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", masterKey(), iv);
  c.setAAD(Buffer.from(ownerId));
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [VERSION, iv, c.getAuthTag(), ct].map((p) => (typeof p === "string" ? p : p.toString("base64url"))).join(".");
}

/** null when the value was tampered with, belongs to someone else, or the secret changed. */
export function open(sealed: string, ownerId: string): string | null {
  const [v, iv, tag, ct] = sealed.split(".");
  if (v !== VERSION || !iv || !tag || !ct) return null;
  try {
    const d = createDecipheriv("aes-256-gcm", masterKey(), Buffer.from(iv, "base64url"));
    d.setAAD(Buffer.from(ownerId));
    d.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([d.update(Buffer.from(ct, "base64url")), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}
