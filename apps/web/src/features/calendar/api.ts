"use client";
import type { EventInput, EventUpdate } from "@gawi/validation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { call, client, type InferResponseType } from "@/lib/client";
import { useQuery } from "@/lib/query";

const c = client.api.w[":workspaceId"].calendar;
export type CalendarFeed = InferResponseType<typeof c.$get, 200>;
export type CalendarItem = CalendarFeed["items"][number];
export type CalendarEvent = InferResponseType<(typeof c.events)[":id"]["$get"], 200>;

// Tasks, bills and loans change elsewhere, so the calendar refetches on every visit.
export const useCalendar = (ws: string | undefined, from: string, to: string) =>
  useQuery({
    queryKey: ["calendar", ws, from, to],
    queryFn: () => call(c.$get({ param: { workspaceId: ws! }, query: { from, to } })),
    enabled: !!ws,
    refetchOnMount: "always",
    placeholderData: (prev) => prev,
  });

export const useEvent = (ws: string | undefined, id: string | null) =>
  useQuery({
    queryKey: ["calendar", ws, "event", id],
    queryFn: () => call(c.events[":id"].$get({ param: { workspaceId: ws!, id: id! } })),
    enabled: !!ws && !!id,
    retry: false,
  });

function useRefresh(ws: string) {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ["calendar", ws] });
}

export function useCreateEvent(ws: string) {
  const refresh = useRefresh(ws);
  return useMutation({
    mutationFn: (json: EventInput) => call(c.events.$post({ param: { workspaceId: ws }, json })),
    onSuccess: (e) => toast.success(`Added ${e.title}`),
    onError: (e) => toast.error(e.message),
    onSettled: refresh,
  });
}

export function useUpdateEvent(ws: string) {
  const refresh = useRefresh(ws);
  return useMutation({
    mutationFn: ({ id, on, ...json }: EventUpdate & { id: string; on?: string }) =>
      call(c.events[":id"].$patch({ param: { workspaceId: ws, id }, query: on ? { on } : {}, json })),
    onSuccess: (_r, v) => toast.success(v.on ? "Saved for that day" : "Event saved"),
    onError: (e) => toast.error(e.message),
    onSettled: refresh,
  });
}

export function useDeleteEvent(ws: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, on }: { id: string; on?: string }) =>
      call(c.events[":id"].$delete({ param: { workspaceId: ws, id }, query: on ? { on } : {} })),
    onSuccess: (_r, v) => toast.success(v.on ? "Removed that day" : "Event deleted"),
    onError: (e) => toast.error(e.message),
    onSettled: (_r, _e, v) =>
      qc.invalidateQueries({
        queryKey: ["calendar", ws],
        // A deleted event's own query would 404 if refetched.
        predicate: (q) => !(q.queryKey[2] === "event" && q.queryKey[3] === v.id && !v.on),
      }),
  });
}
