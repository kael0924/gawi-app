"use client";
import type { VaultBlob } from "@gawi/notes-core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/lib/api";
import { call, client, type InferRequestType, type InferResponseType } from "@/lib/client";
import { useQuery } from "@/lib/query";

const vaultRoute = client.api.me["note-vault"];

export const VAULT_KEY = ["note-vault"] as const;

/** The wrapped notes key and its settings as the server keeps them. Never holds anything readable. */
export type Vault = InferResponseType<typeof vaultRoute.$get, 200>;
export type VaultPatch = InferRequestType<typeof vaultRoute.$patch>["json"];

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

export const useVault = () => useQuery({ queryKey: VAULT_KEY, queryFn: fetchVault });

export function useCreateVault() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (json: VaultBlob) => call(vaultRoute.$post({ json })),
    // Errors are left to the caller: the set-up dialog shows them inline.
    onSuccess: (vault) => qc.setQueryData(VAULT_KEY, vault),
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
    onSuccess: (vault) => qc.setQueryData(VAULT_KEY, vault),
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
      qc.removeQueries({ queryKey: ["note-plain"] });
      qc.invalidateQueries({ queryKey: ["notes"] });
      qc.invalidateQueries({ queryKey: ["note"] });
    },
    // Errors are left to the caller: the reset form shows them inline.
  });
}
