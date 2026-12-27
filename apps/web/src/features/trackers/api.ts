"use client";
import type { EntryInput, EntryUpdate, TrackerInput } from "@gawi/validation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { call, client, type InferResponseType } from "@/lib/client";
import { type ToastAction, useXpFeedback } from "@/lib/progress";
import { useQuery } from "@/lib/query";

const t = client.api.w[":workspaceId"].trackers;
export type TrackerCard = InferResponseType<typeof t.$get, 200>[number];
export type TrackerDetail = InferResponseType<(typeof t)[":id"]["$get"], 200>;

const keys = {
  list: (ws: string) => ["trackers", ws] as const,
  detail: (ws: string, id: string, q: object) => ["trackers", ws, id, q] as const,
};

export const useTrackers = (ws: string | undefined, enabled = true) =>
  useQuery({
    queryKey: keys.list(ws ?? ""),
    queryFn: () => call(t.$get({ param: { workspaceId: ws! }, query: {} })),
    enabled: !!ws && enabled,
  });

export const useTrackerDetail = (ws: string | undefined, id: string, q: { baseline: string; days?: string }) =>
  useQuery({
    queryKey: keys.detail(ws ?? "", id, q),
    queryFn: () => call(t[":id"].$get({ param: { workspaceId: ws!, id }, query: q })),
    enabled: !!ws,
    placeholderData: (prev) => prev,
  });

function useInvalidate(ws: string) {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ["trackers", ws] });
}

/** action: a button on the saved message (Quick log adds View). */
export function useAddEntry(ws: string, action?: ToastAction) {
  const invalidate = useInvalidate(ws);
  const xp = useXpFeedback();
  return useMutation({
    mutationFn: ({ id, ...body }: EntryInput & { id: string; name?: string }) =>
      call(t[":id"].entries.$post({ param: { workspaceId: ws, id }, json: body })),
    onSuccess: (r, vars) => {
      invalidate();
      const label = r.xp > 5 ? `${vars.name ?? "Goal"}: daily goal met` : `Logged ${vars.name ?? ""}`.trim();
      if (!xp(r.xp, r.progress, label, action) && action) toast.success(label, { action });
    },
    onError: (e) => toast.error(e.message),
  });
}

/** Fix a logged entry (value, day, note). */
export function useUpdateEntry(ws: string) {
  const invalidate = useInvalidate(ws);
  const xp = useXpFeedback();
  return useMutation({
    mutationFn: ({ id, ...json }: EntryUpdate & { id: string }) =>
      call(t.entries[":id"].$patch({ param: { workspaceId: ws, id }, json })),
    onSuccess: (r) => {
      invalidate();
      if (r.xp > 0) xp(r.xp, r.progress, "Entry updated, daily goal met");
      else {
        xp(0, r.progress);
        toast.success("Entry updated");
      }
    },
    onError: (e) => toast.error(e.message),
  });
}

type DeletedEntry = {
  id: string;
  trackerId: string;
  value: number;
  occurredAt: string;
  endedAt?: string | null;
  note?: string | null;
};

/** Delete an entry, with Undo: entries are removed for good on the server, so Undo logs the same entry again. */
export function useDeleteEntry(ws: string) {
  const invalidate = useInvalidate(ws);
  const xp = useXpFeedback();
  return useMutation({
    // A bare id (unticking a habit) deletes quietly; a full entry (the Entries list) offers Undo.
    mutationFn: (e: string | DeletedEntry) =>
      call(t.entries[":id"].$delete({ param: { workspaceId: ws, id: typeof e === "string" ? e : e.id } })),
    onSuccess: (r, e) => {
      invalidate();
      xp(0, r.progress);
      if (typeof e === "string") return;
      toast("Entry deleted", {
        action: {
          label: "Undo",
          onClick: () =>
            call(
              t[":id"].entries.$post({
                param: { workspaceId: ws, id: e.trackerId },
                json: {
                  value: e.value,
                  occurredAt: e.occurredAt,
                  ...(e.endedAt ? { endedAt: e.endedAt } : {}),
                  ...(e.note ? { note: e.note } : {}),
                },
              }),
            ).then(
              (res) => {
                invalidate();
                xp(0, res.progress);
              },
              (err: Error) => toast.error(err.message),
            ),
        },
      });
    },
    onError: (e) => toast.error(e.message),
  });
}

export function useCreateTracker(ws: string) {
  const invalidate = useInvalidate(ws);
  return useMutation({
    mutationFn: (json: TrackerInput) => call(t.$post({ param: { workspaceId: ws }, json })),
    onSuccess: (r) => {
      invalidate();
      toast.success(`${r.name} added`);
    },
    onError: (e) => toast.error(e.message),
  });
}

export function useUpdateTracker(ws: string) {
  const invalidate = useInvalidate(ws);
  return useMutation({
    mutationFn: ({ id, ...json }: { id: string } & Parameters<(typeof t)[":id"]["$patch"]>[0]["json"]) =>
      call(t[":id"].$patch({ param: { workspaceId: ws, id }, json })),
    onSuccess: invalidate,
    onError: (e) => toast.error(e.message),
  });
}

export function useDeleteTracker(ws: string) {
  const invalidate = useInvalidate(ws);
  return useMutation({
    mutationFn: (id: string) => call(t[":id"].$delete({ param: { workspaceId: ws, id } })),
    onSuccess: invalidate,
    onError: (e) => toast.error(e.message),
  });
}
