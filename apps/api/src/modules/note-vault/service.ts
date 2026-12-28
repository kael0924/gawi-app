import type { Db } from "@gawi/db";
import { and, asc, count, eq, inArray, schema, sql } from "@gawi/db";
import type { passkeyInput, vaultInput, vaultPatch } from "@gawi/validation";
import { HTTPException } from "hono/http-exception";
import type { z } from "zod";
import { removeFiles } from "../../lib/files.ts";

const V = schema.noteVaults;

type VaultInput = z.infer<typeof vaultInput>;
type VaultPatch = z.infer<typeof vaultPatch>;
type VaultRow = typeof V.$inferSelect;

/** What the browser needs to unlock: wrapped keys only, never anything that opens a note on its own. */
function shape(row: VaultRow) {
  return {
    kdf: row.kdf,
    kdfParams: row.kdfParams,
    salt: row.salt,
    wrappedByPassphrase: row.wrappedByPassphrase,
    recoverySalt: row.recoverySalt,
    wrappedByRecovery: row.wrappedByRecovery,
    keyVersion: row.keyVersion,
    hasRecovery: row.wrappedByRecovery !== null,
    recoveryCreatedAt: row.recoveryCreatedAt,
    updatedAt: row.updatedAt,
  };
}

const K = schema.noteVaultPasskeys;
type PasskeyInput = z.infer<typeof passkeyInput>;
export const MAX_PASSKEYS = 10;

const passkeyColumns = {
  id: K.id,
  credentialId: K.credentialId,
  name: K.name,
  prfSalt: K.prfSalt,
  wrappedByPasskey: K.wrappedByPasskey,
  keyVersion: K.keyVersion,
  transports: K.transports,
  createdAt: K.createdAt,
  lastUsedAt: K.lastUsedAt,
};

export async function getVault(db: Db, userId: string) {
  const [row] = await db.select().from(V).where(eq(V.userId, userId));
  if (!row) return null;
  const passkeys = await db.select(passkeyColumns).from(K).where(eq(K.userId, userId)).orderBy(asc(K.createdAt));
  return { ...shape(row), passkeys };
}

function isUniqueViolation(e: unknown): boolean {
  const err = e as { code?: string; cause?: unknown } | null;
  return err?.code === "23505" || (err?.cause !== undefined && isUniqueViolation(err.cause));
}

/** Adds a device's fingerprint unlock. Null when there's no vault. The vault row is locked so the cap holds under races. */
export async function addPasskey(db: Db, userId: string, input: PasskeyInput) {
  try {
    return await db.transaction(async (tx) => {
      const [vault] = await tx.select({ keyVersion: V.keyVersion }).from(V).where(eq(V.userId, userId)).for("update");
      if (!vault) return null;
      if (input.keyVersion !== vault.keyVersion) throw new HTTPException(400, { message: "This key is out of date." });
      const [{ n } = { n: 0 }] = await tx.select({ n: count() }).from(K).where(eq(K.userId, userId));
      if (n >= MAX_PASSKEYS) throw new HTTPException(409, { message: "You can add up to 10 devices." });
      const [row] = await tx
        .insert(K)
        .values({ ...input, userId })
        .returning(passkeyColumns);
      return row!;
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw new HTTPException(409, { message: "This device is already added." });
    throw e;
  }
}

/** False when the device isn't this person's. */
export async function markPasskeyUsed(db: Db, userId: string, id: string) {
  const rows = await db
    .update(K)
    .set({ lastUsedAt: new Date() })
    .where(and(eq(K.id, id), eq(K.userId, userId)))
    .returning({ id: K.id });
  return rows.length > 0;
}

/** False when the device isn't this person's. */
export async function removePasskey(db: Db, userId: string, id: string) {
  const rows = await db
    .delete(K)
    .where(and(eq(K.id, id), eq(K.userId, userId)))
    .returning({ id: K.id });
  return rows.length > 0;
}

export async function createVault(db: Db, userId: string, input: VaultInput) {
  const [row] = await db
    .insert(V)
    .values({ ...input, userId, recoveryCreatedAt: input.wrappedByRecovery === null ? null : new Date() })
    .onConflictDoNothing()
    .returning();
  if (!row) throw new HTTPException(409, { message: "Locked notes are already set up" });
  return shape(row);
}

/** Null when there's no vault; throws a 409 carrying the current updatedAt when someone else changed it first. */
export async function patchVault(db: Db, userId: string, patch: VaultPatch) {
  const { expectedUpdatedAt, ...fields } = patch;
  const set: Partial<typeof V.$inferInsert> = { ...fields };
  if (fields.wrappedByRecovery !== undefined)
    set.recoveryCreatedAt = fields.wrappedByRecovery === null ? null : new Date();
  const [row] = await db
    .update(V)
    .set(set)
    .where(
      and(
        eq(V.userId, userId),
        sql`date_trunc('milliseconds', ${V.updatedAt}) = date_trunc('milliseconds', ${expectedUpdatedAt}::timestamptz)`,
      ),
    )
    .returning();
  if (row) return shape(row);
  const current = await getVault(db, userId);
  if (!current) return null;
  throw new ConflictError(current.updatedAt);
}

export class ConflictError extends Error {
  constructor(readonly updatedAt: Date) {
    super("Locked notes settings changed elsewhere");
  }
}

/** Forgot both passphrase and phrase: the locked notes can never open again, so they and the vault go. */
export async function resetVault(db: Db, userId: string) {
  const N = schema.notes;
  const [personal] = await db
    .select({ id: schema.organization.id })
    .from(schema.member)
    .innerJoin(schema.organization, eq(schema.organization.id, schema.member.organizationId))
    .where(and(eq(schema.member.userId, userId), eq(schema.organization.kind, "personal")))
    .limit(1);
  const F = schema.files;
  // Rows go in one transaction; stored files are removed only after it commits, so a rollback never leaves a
  // file row pointing at a deleted blob.
  const pathnames = await db.transaction(async (tx) => {
    let paths: string[] = [];
    if (personal) {
      const gone = await tx
        .delete(N)
        .where(and(eq(N.locked, true), eq(N.createdBy, userId), eq(N.workspaceId, personal.id)))
        .returning({ id: N.id });
      const ids = gone.map((g) => g.id);
      if (ids.length) {
        const rows = await tx
          .delete(F)
          .where(and(eq(F.workspaceId, personal.id), eq(F.targetType, "note"), inArray(F.targetId, ids)))
          .returning({ pathname: F.pathname });
        paths = rows.map((r) => r.pathname);
      }
    }
    await tx.delete(V).where(eq(V.userId, userId));
    // Passkeys go with the vault (cascade); the diary lock has nothing left to unlock with.
    await tx.update(schema.userPreferences).set({ diaryLock: false }).where(eq(schema.userPreferences.userId, userId));
    return paths;
  });
  await removeFiles(pathnames);
}
