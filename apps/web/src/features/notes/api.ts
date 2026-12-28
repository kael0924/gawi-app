"use client";
import type { NoteInput, NoteUpdate } from "@gawi/validation";
import { keepPreviousData, type QueryClient, useMutation, useQueries, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { call, client, type InferResponseType } from "@/lib/client";
import { useQuery } from "@/lib/query";
import { NOTE_PLAIN_KEY, type TiptapDoc, useNoteLock } from "./locked/lock-store";
import { VAULT_KEY, type Vault } from "./locked/vault-api";

const w = client.api.w[":workspaceId"];
export type NoteSummary = InferResponseType<typeof w.notes.$get, 200>[number];
export type Note = InferResponseType<(typeof w.notes)[":id"]["$get"], 200>;
export type NoteTag = InferResponseType<(typeof w)["note-tags"]["$get"], 200>[number];
export type NoteSort = "updated" | "created" | "title";

export const useNotes = (ws: string | undefined, q: { q?: string; tag?: string; sort: NoteSort }) =>
  useQuery({
    queryKey: ["notes", ws, q],
    queryFn: () =>
      call(
        w.notes.$get({
          param: { workspaceId: ws! },
          query: { sort: q.sort, ...(q.q ? { q: q.q } : {}), ...(q.tag ? { tag: q.tag } : {}) },
        }),
      ),
    enabled: !!ws,
    placeholderData: keepPreviousData,
  });

const getNote = (ws: string, id: string) => call(w.notes[":id"].$get({ param: { workspaceId: ws, id } }));

export const useNote = (ws: string | undefined, id: string | undefined) =>
  useQuery({
    queryKey: ["note", ws, id],
    queryFn: () => getNote(ws!, id!),
    enabled: !!ws && !!id,
    // The editor owns the content while open; don't overwrite typing with a refetch.
    refetchOnWindowFocus: false,
    staleTime: Number.POSITIVE_INFINITY,
  });

/**
 * The note as the server has it right now (never the cached copy), also written to the cache. Offline it fails at
 * once instead of waiting for the network, so the caller can say so rather than act later on an old answer.
 */
export const fetchFreshNote = (qc: QueryClient, ws: string, id: string) =>
  qc.fetchQuery({
    queryKey: ["note", ws, id],
    queryFn: () => getNote(ws, id),
    staleTime: 0,
    retry: false,
    networkMode: "always",
  });

export const useNoteTags = (ws?: string) =>
  useQuery({
    queryKey: ["note-tags", ws],
    queryFn: () => call(w["note-tags"].$get({ param: { workspaceId: ws! } })),
    enabled: !!ws,
  });

function useRefresh(ws: string) {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ["notes", ws] });
    qc.invalidateQueries({ queryKey: ["note-tags", ws] });
  };
}

export function useCreateNote(ws: string) {
  const refresh = useRefresh(ws);
  return useMutation({
    mutationFn: (json: NoteInput) => call(w.notes.$post({ param: { workspaceId: ws }, json })),
    onSuccess: refresh,
    onError: (e) => toast.error(e.message),
  });
}

export function useUpdateNote(ws: string) {
  const qc = useQueryClient();
  const refresh = useRefresh(ws);
  return useMutation({
    mutationFn: ({ id, ...json }: NoteUpdate & { id: string }) =>
      call(w.notes[":id"].$patch({ param: { workspaceId: ws, id }, json })),
    onSuccess: (note) => {
      // Keep the open note's metadata (saved time, word count, tags) fresh without touching its content.
      qc.setQueryData<Note>(["note", ws, note.id], (old) => (old ? { ...note, content: old.content } : note));
      refresh();
    },
    onError: (e) => toast.error(`Couldn't save: ${e.message}`),
  });
}

export function useDeleteNote(ws: string) {
  const refresh = useRefresh(ws);
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => call(w.notes[":id"].$delete({ param: { workspaceId: ws, id } })),
    onSuccess: (_r, id) => {
      // Drop it from every cached list now, so the list never shows the deleted note while it refetches.
      qc.setQueriesData<NoteSummary[]>({ queryKey: ["notes", ws] }, (list) => list?.filter((n) => n.id !== id));
      qc.removeQueries({ queryKey: [...NOTE_PLAIN_KEY, id] });
      refresh();
    },
    onError: (e) => toast.error(e.message),
  });
}

export function useTagActions(ws: string) {
  const qc = useQueryClient();
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["notes", ws] });
    qc.invalidateQueries({ queryKey: ["note-tags", ws] });
    qc.invalidateQueries({ queryKey: ["note", ws] });
  };
  const opts = { onSuccess: refresh, onError: (e: Error) => toast.error(e.message) };
  const t = w["note-tags"][":id"];
  return {
    rename: useMutation({
      mutationFn: ({ id, name }: { id: string; name: string }) =>
        call(t.$patch({ param: { workspaceId: ws, id }, json: { name } })),
      ...opts,
    }),
    merge: useMutation({
      mutationFn: ({ id, into }: { id: string; into: string }) =>
        call(t.merge.$post({ param: { workspaceId: ws, id }, json: { into } })),
      ...opts,
    }),
    remove: useMutation({ mutationFn: (id: string) => call(t.$delete({ param: { workspaceId: ws, id } })), ...opts }),
  };
}

export const exportUrl = (ws: string, id: string) => `/api/w/${ws}/notes/${id}/export`;

// ---------------------------------------------------------------------------------------------------------------
// Locked notes. The readable body of a locked note never goes to the server (except on an explicit "Remove lock"),
// and lives in the query cache only under NOTE_PLAIN_KEY, which the lock store clears on every lock.

/**
 * The vault's key version, read when sealing (not from a render): it is bound into the ciphertext, and right after
 * first-time set-up the vault is in the cache before any component has re-rendered with it.
 */
const keyVersionOf = (qc: ReturnType<typeof useQueryClient>) =>
  qc.getQueryData<Vault | null>(VAULT_KEY)?.keyVersion ?? 1;

/** An empty Tiptap doc: the body of a new locked note. */
const EMPTY_DOC = { type: "doc", content: [{ type: "paragraph" }] };

/** The body of a locked note, decrypted on this device. Only runs while locked notes are unlocked. */
/** `active`: false once the caller no longer needs the text (the editor was seeded), so later saves don't decrypt. */
export function usePlainNote(_ws: string | undefined, note: Note, active = true) {
  const { unlocked, open } = useNoteLock();
  return useQuery({
    queryKey: [...NOTE_PLAIN_KEY, note.id, note.updatedAt],
    queryFn: () => open({ cipher: note.cipher!, iv: note.iv! }, note.id, note.keyVersion ?? 1),
    // Gated on `unlocked`: a lock clears this cache, and nothing may start filling it again until the next unlock.
    enabled: active && unlocked && note.locked && !!note.cipher && !!note.iv,
    retry: false,
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: false,
  });
}

/** At most this many locked notes are opened for a search on this device. */
const SEARCH_LOCKED_MAX = 100;
/** And at most this many are fetched at once, so a search isn't a burst of a hundred requests. */
const SEARCH_FETCH_AT_ONCE = 6;
let fetching = 0;
const waiting: (() => void)[] = [];
/** Runs `job` once fewer than SEARCH_FETCH_AT_ONCE are running; a finished job hands its slot straight on. */
async function inTurn<T>(job: () => Promise<T>): Promise<T> {
  if (fetching >= SEARCH_FETCH_AT_ONCE) await new Promise<void>((go) => waiting.push(go));
  else fetching++;
  try {
    return await job();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else fetching--;
  }
}

/**
 * While locked notes are open: the text of each locked note in `notes`, fetched and decrypted in this browser, for
 * search on this device. Same cache entries as usePlainNote, so a lock clears them and nothing refills them until the
 * next unlock. `doc` is undefined while locked or still decrypting.
 */
export function useLockedDocs(ws: string | undefined, notes: NoteSummary[]) {
  const { unlocked, open } = useNoteLock();
  const list = notes.filter((n) => n.locked).slice(0, SEARCH_LOCKED_MAX);
  return useQueries({
    queries: list.map((n) => ({
      queryKey: [...NOTE_PLAIN_KEY, n.id, n.updatedAt],
      queryFn: (): Promise<TiptapDoc> =>
        inTurn(async () => {
          const full = await call(w.notes[":id"].$get({ param: { workspaceId: ws!, id: n.id } }));
          if (!full.locked || !full.cipher || !full.iv) throw new Error("This note isn't locked any more");
          return open({ cipher: full.cipher, iv: full.iv }, full.id, full.keyVersion ?? 1);
        }),
      enabled: unlocked && !!ws,
      retry: false,
      staleTime: Number.POSITIVE_INFINITY,
      refetchOnWindowFocus: false,
    })),
    // `settled`: fetched and decrypted, or failed; false while waiting its turn.
    combine: (results) =>
      results.map((r, i) => ({ note: list[i]!, doc: unlocked ? r.data : undefined, settled: !r.isPending })),
  });
}

/** Puts a note the server sent back into the open-note cache and refreshes the list. */
export function useApplyNote(ws: string) {
  const qc = useQueryClient();
  const refresh = useRefresh(ws);
  return (note: Note) => {
    qc.setQueryData<Note>(["note", ws, note.id], note);
    refresh();
  };
}

/**
 * One PATCH, with no toast: the locked editor handles errors itself (a 409 shows the conflict bar). `keepalive`
 * lets a save started on page hide finish; browsers cap keepalive bodies at about 64 KB, so callers pass it only
 * for small ones.
 */
export const patchNote = (ws: string, id: string, json: NoteUpdate, keepalive = false) =>
  call(
    w.notes[":id"].$patch({ param: { workspaceId: ws, id }, json }, keepalive ? { init: { keepalive } } : undefined),
  );

/** New locked note: sealed in the browser under an id picked here (the id is bound into the ciphertext). */
export function useCreateLockedNote(ws: string) {
  const { seal } = useNoteLock();
  const qc = useQueryClient();
  const refresh = useRefresh(ws);
  return useMutation({
    /** Empty by default; the editor passes a doc and title to keep local edits as a copy (see conflict + lock). */
    mutationFn: async (from: { doc?: unknown; title?: string } | undefined) => {
      const id = crypto.randomUUID();
      const sealed = await seal(from?.doc ?? EMPTY_DOC, id);
      const keyVersion = keyVersionOf(qc);
      const title = (from?.title ?? "").slice(0, 200);
      return call(
        w.notes.$post({ param: { workspaceId: ws }, json: { id, title, locked: true, keyVersion, ...sealed } }),
      );
    },
    onSuccess: refresh,
  });
}

/**
 * Locks a note: the caller seals the current doc first, so if sealing fails nothing is sent and the note stays as
 * it was. The server keeps the ciphertext and deletes the readable copy in one step.
 */
export function useLockNote(ws: string) {
  const qc = useQueryClient();
  const apply = useApplyNote(ws);
  return useMutation({
    /** `expectedUpdatedAt`: the updatedAt the sealed doc was read at. A stale one is refused with a 409. */
    mutationFn: ({
      id,
      cipher,
      iv,
      expectedUpdatedAt,
    }: {
      id: string;
      cipher: string;
      iv: string;
      expectedUpdatedAt: string;
    }) =>
      call(
        w.notes[":id"].lock.$post({
          param: { workspaceId: ws, id },
          json: { cipher, iv, keyVersion: keyVersionOf(qc), expectedUpdatedAt },
        }),
      ),
    onSuccess: (note, { id }) => {
      qc.removeQueries({ queryKey: [...NOTE_PLAIN_KEY, id] });
      apply(note);
    },
  });
}

/** Removes a lock for good: the decrypted doc goes back to the server as ordinary note text. */
export function useUnlockNote(ws: string) {
  const qc = useQueryClient();
  const apply = useApplyNote(ws);
  return useMutation({
    mutationFn: ({ id, content, expectedUpdatedAt }: { id: string; content: TiptapDoc; expectedUpdatedAt: string }) =>
      call(
        w.notes[":id"].unlock.$post({
          param: { workspaceId: ws, id },
          json: { content: content as NoteUpdate["content"] & object, expectedUpdatedAt },
        }),
      ),
    onSuccess: (note, { id }) => {
      qc.removeQueries({ queryKey: [...NOTE_PLAIN_KEY, id] });
      apply(note);
    },
  });
}
