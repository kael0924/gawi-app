"use client";
import type { PasskeyBlob, VaultBlob } from "@gawi/notes-core";
import { type QueryClient, useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/lib/api";
import { call, client, type InferRequestType, type InferResponseType } from "@/lib/client";
import { useQuery } from "@/lib/query";

const vaultRoute = client.api.me["note-vault"];

export const VAULT_KEY = ["note-vault"] as const;

/** The wrapped notes key and its settings as the server keeps them. Never holds anything readable. */
export type Vault = InferResponseType<typeof vaultRoute.$get, 200>;
export type VaultPatch = InferRequestType<typeof vaultRoute.$patch>["json"];
export type PasskeyInput = InferRequestType<typeof vaultRoute.passkeys.$post>["json"];
/** A fingerprint device as listed in the vault (id is the row id; credentialId is the authenticator's). */
export type VaultPasskey = Vault["passkeys"][number];

/** The vault, or null when locked notes aren't set up yet (the API answers 404). */
export async function fetchVault(): Promise<Vault | null> {
  try {
    return await call(vaultRoute.$get());
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}

/**
 * The fields the crypto module reads. kdf and kdfParams come back as plain JSON types; the API validated them on
 * write (vaultInput) and the crypto module rejects a KDF it doesn't know with UnsupportedKdfError.
 */
export function toVaultBlob(v: Vault): VaultBlob {
  return {
    kdf: v.kdf as VaultBlob["kdf"],
    kdfParams: v.kdfParams as VaultBlob["kdfParams"],
    salt: v.salt,
    wrappedByPassphrase: v.wrappedByPassphrase,
    recoverySalt: v.recoverySalt,
    wrappedByRecovery: v.wrappedByRecovery,
    keyVersion: v.keyVersion,
  };
}

/**
 * The devices that can unlock the vault as it is now: rows wrapped for an older key (before a passphrase reset
 * changed it) can't, so they are left out. Settings still lists them from vault.passkeys.
 */
export function usablePasskeys(v: Vault): (PasskeyBlob & { id: string; transports: string[] })[] {
  return v.passkeys
    .filter((p) => p.keyVersion === v.keyVersion)
    .map((p) => ({
      id: p.id,
      credentialId: p.credentialId,
      prfSalt: p.prfSalt,
      wrappedByPasskey: p.wrappedByPasskey,
      keyVersion: p.keyVersion,
      transports: p.transports,
    }));
}

export const useVault = () => useQuery({ queryKey: VAULT_KEY, queryFn: fetchVault });

export function useCreateVault() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (json: VaultBlob) => call(vaultRoute.$post({ json })),
    // Errors are left to the caller: the set-up dialog shows them inline. A new vault has no devices yet.
    onSuccess: (vault) => qc.setQueryData<Vault | null>(VAULT_KEY, { ...vault, passkeys: [] }),
  });
}

/**
 * Changes the passphrase wrap and/or recovery fields. Pass the vault's current updatedAt as expectedUpdatedAt.
 * A 409 rejects with ApiError (status 409, body.updatedAt is the server's); the vault is refetched so the caller
 * can retry. Errors are left to the caller, which shows them inline.
 */
export function usePatchVault() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (json: VaultPatch) => call(vaultRoute.$patch({ json })),
    // The answer carries no device list; a patch never changes it (nor the notes key), so keep the one we have.
    onSuccess: (vault) =>
      qc.setQueryData<Vault | null>(VAULT_KEY, (old) => ({ ...vault, passkeys: old?.passkeys ?? [] })),
    onError: (e) => {
      if (e instanceof ApiError && e.status === 409) qc.invalidateQueries({ queryKey: VAULT_KEY });
    },
  });
}

/**
 * Forgot both passphrase and phrase: deletes the vault and every locked note of this person. The caller should
 * also lock (useNoteLock().lockAll) so no key for the old vault stays in memory.
 */
export function useResetVault() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => call(vaultRoute.$delete()),
    onSuccess: () => {
      qc.setQueryData(VAULT_KEY, null);
      // The server also turned the Diary lock off.
      qc.invalidateQueries({ queryKey: ["me"] });
      qc.removeQueries({ queryKey: ["note-plain"] });
      qc.invalidateQueries({ queryKey: ["notes"] });
      qc.invalidateQueries({ queryKey: ["note"] });
    },
    // Errors are left to the caller: the reset form shows them inline.
  });
}

/**
 * Stores a device made by enrolPasskey. Errors are left to the caller, which shows them inline (404 not set up,
 * 400 "This key is out of date.", 409 "You can add up to 10 devices." or "This device is already added.").
 */
export function useAddPasskey() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (json: PasskeyInput) => call(vaultRoute.passkeys.$post({ json })),
    onSettled: () => qc.invalidateQueries({ queryKey: VAULT_KEY }),
  });
}

/** Removes a device by its row id. Errors are left to the caller. */
export function useRemovePasskey() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => call(vaultRoute.passkeys[":id"].$delete({ param: { id } })),
    onSettled: () => qc.invalidateQueries({ queryKey: VAULT_KEY }),
  });
}

/** Notes that a device just unlocked (for "last used" in Settings). Fire and forget: a miss changes nothing. */
export function markPasskeyUsed(id: string, qc: QueryClient): void {
  call(vaultRoute.passkeys[":id"].used.$post({ param: { id } }))
    .then(() => qc.invalidateQueries({ queryKey: VAULT_KEY }))
    .catch(() => {});
}
