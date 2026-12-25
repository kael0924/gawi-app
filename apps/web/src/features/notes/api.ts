"use client";
import type { NoteInput, NoteUpdate } from "@gawi/validation";
import { keepPreviousData, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { call, client, type InferResponseType } from "@/lib/client";
import { useQuery } from "@/lib/query";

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

export const useNote = (ws: string | undefined, id: string | undefined) =>
  useQuery({
    queryKey: ["note", ws, id],
    queryFn: () => call(w.notes[":id"].$get({ param: { workspaceId: ws!, id: id! } })),
    enabled: !!ws && !!id,
    // The editor owns the content while open; don't overwrite typing with a refetch.
    refetchOnWindowFocus: false,
    staleTime: Number.POSITIVE_INFINITY,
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
