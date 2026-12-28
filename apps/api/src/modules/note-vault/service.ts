import type { Db } from "@gawi/db";
import { and, eq, schema, sql } from "@gawi/db";
import type { vaultInput, vaultPatch } from "@gawi/validation";
import { HTTPException } from "hono/http-exception";
import type { z } from "zod";
import { dropAttachments } from "../files/service.ts";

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

export async function getVault(db: Db, userId: string) {
  const [row] = await db.select().from(V).where(eq(V.userId, userId));
  return row ? shape(row) : null;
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
  await db.transaction(async (tx) => {
    if (personal) {
      const gone = await tx
        .delete(N)
        .where(and(eq(N.locked, true), eq(N.createdBy, userId), eq(N.workspaceId, personal.id)))
        .returning({ id: N.id });
      await dropAttachments(
        tx as unknown as Db,
        personal.id,
        "note",
        gone.map((g) => g.id),
      );
    }
    await tx.delete(V).where(eq(V.userId, userId));
  });
}
