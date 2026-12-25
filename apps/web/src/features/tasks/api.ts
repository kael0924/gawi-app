"use client";
import type { TaskInput, TaskUpdate } from "@gawi/validation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { call, client, type InferResponseType } from "@/lib/client";
import { useXpFeedback } from "@/lib/progress";
import { useQuery } from "@/lib/query";

const w = client.api.w[":workspaceId"];
export type Task = InferResponseType<typeof w.tasks.$get, 200>[number];
export type TaskListsData = InferResponseType<(typeof w)["task-lists"]["$get"], 200>;
export type Member = InferResponseType<typeof w.members.$get, 200>[number];
export type View = "today" | "upcoming" | "inbox" | "completed" | "all";

export const useTaskLists = (ws?: string) =>
  useQuery({
    queryKey: ["task-lists", ws],
    queryFn: () => call(w["task-lists"].$get({ param: { workspaceId: ws! } })),
    enabled: !!ws,
  });

export const useTasks = (ws: string | undefined, q: { view: View; list?: string; q?: string }) =>
  useQuery({
    queryKey: ["tasks", ws, q],
    queryFn: () => call(w.tasks.$get({ param: { workspaceId: ws! }, query: q })),
    enabled: !!ws,
  });

export const useMembers = (ws?: string) =>
  useQuery({
    queryKey: ["members", ws],
    queryFn: () => call(w.members.$get({ param: { workspaceId: ws! } })),
    enabled: !!ws,
    staleTime: 60_000,
  });

function useRefresh(ws: string) {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ["tasks", ws] });
    qc.invalidateQueries({ queryKey: ["task-lists", ws] });
  };
}

export function useCreateTask(ws: string) {
  const refresh = useRefresh(ws);
  return useMutation({
    mutationFn: (json: TaskInput) => call(w.tasks.$post({ param: { workspaceId: ws }, json })),
    onSuccess: refresh,
    onError: (e) => toast.error(e.message),
  });
}

export function useUpdateTask(ws: string) {
  const qc = useQueryClient();
  const refresh = useRefresh(ws);
  const xp = useXpFeedback();
  return useMutation({
    mutationFn: ({ id, ...json }: TaskUpdate & { id: string }) =>
      call(w.tasks[":id"].$patch({ param: { workspaceId: ws, id }, json })),
    // Optimistic: the row reflects the change at once.
    onMutate: async ({ id, ...patch }) => {
      await qc.cancelQueries({ queryKey: ["tasks", ws] });
      const snapshots = qc.getQueriesData<Task[]>({ queryKey: ["tasks", ws] });
      for (const [key, data] of snapshots)
        if (data)
          qc.setQueryData(
            key,
            data.map((t) => (t.id === id ? ({ ...t, ...patch } as Task) : t)),
          );
      return { snapshots };
    },
    onError: (e, _v, ctx) => {
      for (const [key, data] of ctx?.snapshots ?? []) qc.setQueryData(key, data);
      toast.error(e.message);
    },
    onSuccess: (r) => {
      if (r.xp !== 0) xp(r.xp, r.progress ?? undefined, r.next ? `Next: ${r.next.dueDate}` : "Task done");
      if (r.next) toast(`${r.task.title} repeats`, { description: `Next one is due ${r.next.dueDate}` });
    },
    onSettled: refresh,
  });
}

export function useDeleteTask(ws: string) {
  const refresh = useRefresh(ws);
  return useMutation({
    mutationFn: (id: string) => call(w.tasks[":id"].$delete({ param: { workspaceId: ws, id } })),
    onSuccess: refresh,
    onError: (e) => toast.error(e.message),
  });
}

export function useCreateList(ws: string) {
  const refresh = useRefresh(ws);
  return useMutation({
    mutationFn: (json: { name: string }) => call(w["task-lists"].$post({ param: { workspaceId: ws }, json })),
    onSuccess: refresh,
    onError: (e) => toast.error(e.message),
  });
}

export function useRenameList(ws: string) {
  const refresh = useRefresh(ws);
  return useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) =>
      call(w["task-lists"][":id"].$patch({ param: { workspaceId: ws, id }, json: { name } })),
    onSuccess: refresh,
    onError: (e) => toast.error(e.message),
  });
}

export function useDeleteList(ws: string) {
  const refresh = useRefresh(ws);
  return useMutation({
    mutationFn: (id: string) => call(w["task-lists"][":id"].$delete({ param: { workspaceId: ws, id } })),
    onSuccess: refresh,
    onError: (e) => toast.error(e.message),
  });
}
