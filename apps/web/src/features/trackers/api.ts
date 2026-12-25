"use client";
import type { EntryInput, TrackerInput } from "@gawi/validation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { call, client, type InferResponseType } from "@/lib/client";
import { useXpFeedback } from "@/lib/progress";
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

export function useAddEntry(ws: string) {
  const invalidate = useInvalidate(ws);
  const xp = useXpFeedback();
  return useMutation({
    mutationFn: ({ id, ...body }: EntryInput & { id: string; name?: string }) =>
      call(t[":id"].entries.$post({ param: { workspaceId: ws, id }, json: body })),
    onSuccess: (r, vars) => {
      invalidate();
      xp(r.xp, r.progress, r.xp > 5 ? `${vars.name ?? "Goal"}: daily goal met` : `Logged ${vars.name ?? ""}`.trim());
    },
    onError: (e) => toast.error(e.message),
  });
}

export function useDeleteEntry(ws: string) {
  const invalidate = useInvalidate(ws);
  const xp = useXpFeedback();
  return useMutation({
    mutationFn: (id: string) => call(t.entries[":id"].$delete({ param: { workspaceId: ws, id } })),
    onSuccess: (r) => {
      invalidate();
      xp(0, r.progress);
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
