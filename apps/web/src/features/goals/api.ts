"use client";
import type { GoalInput, GoalStepInput } from "@gawi/validation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { celebrate } from "@/lib/celebrate";
import { call, client, type InferResponseType } from "@/lib/client";
import { useXpFeedback } from "@/lib/progress";
import { useQuery } from "@/lib/query";

const g = client.api.w[":workspaceId"].goals;
export type GoalList = InferResponseType<typeof g.$get, 200>;
export type Goal = GoalList["goals"][number];
export type GoalDetail = InferResponseType<(typeof g)[":id"]["$get"], 200>;
export type GoalStep = Goal["steps"][number];
export type LinkOptions = InferResponseType<typeof g.links.$get, 200>;
type Change = { goal?: GoalDetail; xp: number; progress: Parameters<ReturnType<typeof useXpFeedback>>[1] | null };

const P = (ws: string) => ({ workspaceId: ws });

// Linked steps tick on the server when trackers or savings change, so always refetch on visit.
export const useGoals = (ws: string | undefined, year?: number) =>
  useQuery({
    queryKey: ["goals", ws, "list", year ?? "now"],
    queryFn: () => call(g.$get({ param: P(ws!), query: year ? { year: String(year) } : {} })),
    enabled: !!ws,
    refetchOnMount: "always",
    placeholderData: (prev) => prev,
  });

export const useGoal = (ws: string | undefined, id: string) =>
  useQuery({
    queryKey: ["goals", ws, "detail", id],
    queryFn: () => call(g[":id"].$get({ param: { ...P(ws!), id } })),
    enabled: !!ws,
    refetchOnMount: "always",
    retry: false,
  });

export const useLinkOptions = (ws: string | undefined, enabled: boolean) =>
  useQuery({
    queryKey: ["goals", ws, "links"],
    queryFn: () => call(g.links.$get({ param: P(ws!) })),
    enabled: !!ws && enabled,
  });

/** Shared by every goal write: refresh, show XP, and celebrate a goal that just finished. */
function useGoalMutation<V>(
  ws: string,
  fn: (v: V) => Promise<Change>,
  label: (r: Change, v: V) => string | undefined,
  /** A deleted goal: its own page is left out of the refresh so it isn't fetched again (404). */
  gone?: (v: V) => string,
) {
  const qc = useQueryClient();
  const xp = useXpFeedback();
  return useMutation({
    mutationFn: async (v: V) => {
      const before = qc
        .getQueriesData<GoalDetail | GoalList>({ queryKey: ["goals", ws] })
        .flatMap(([, d]) => (d && "goals" in d ? d.goals : d && "steps" in d ? [d] : []));
      const r = await fn(v);
      const was = before.find((x) => x.id === r.goal?.id)?.status;
      return { r, finished: !!r.goal && r.goal.status === "done" && was !== undefined && was !== "done" };
    },
    onSuccess: ({ r, finished }, v) => {
      const goneId = gone?.(v);
      qc.invalidateQueries({ queryKey: ["goals", ws], predicate: (q) => !goneId || q.queryKey[3] !== goneId });
      if (r.goal) qc.setQueryData(["goals", ws, "detail", r.goal.id], r.goal);
      if (finished) {
        celebrate();
        toast.success(`${r.goal!.title} is done`, {
          description: r.goal!.bonus.paidOn
            ? `Finishing bonus +${r.goal!.bonus.amount} XP`
            : `The +${r.goal!.bonus.amount} XP bonus arrives once the goal is a week old.`,
        });
        xp(0, r.progress ?? undefined);
        return;
      }
      if (r.xp > 0) xp(r.xp, r.progress ?? undefined, label(r, v));
      else {
        xp(0, r.progress ?? undefined);
        const msg = label(r, v);
        if (msg) toast.success(msg, r.xp < 0 ? { description: `${r.xp} XP` } : undefined);
      }
    },
    onError: (e) => toast.error(e.message),
  });
}

export const useCreateGoal = (ws: string) =>
  useGoalMutation(
    ws,
    (json: GoalInput) => call(g.$post({ param: P(ws), json })),
    (r) => `Added “${r.goal?.title}”`,
  );

type GoalPatch = Parameters<(typeof g)[":id"]["$patch"]>[0]["json"];
export const useUpdateGoal = (ws: string) =>
  useGoalMutation(
    ws,
    ({ id, ...json }: GoalPatch & { id: string }) => call(g[":id"].$patch({ param: { ...P(ws), id }, json })),
    (_r, v) =>
      v.status === "paused"
        ? "Goal paused. It's waiting whenever you want it."
        : v.status === "dropped"
          ? "Goal dropped. Nothing is lost."
          : v.status === "active"
            ? "Goal resumed"
            : "Goal saved",
  );

export const useDeleteGoal = (ws: string) =>
  useGoalMutation(
    ws,
    (id: string) => call(g[":id"].$delete({ param: { ...P(ws), id } })),
    () => "Goal deleted",
    (id) => id,
  );

export const useAddStep = (ws: string) =>
  useGoalMutation(
    ws,
    ({ id, ...json }: GoalStepInput & { id: string }) => call(g[":id"].steps.$post({ param: { ...P(ws), id }, json })),
    (_r, v) => `Added “${v.title}”`,
  );

type StepPatch = Parameters<(typeof g)[":id"]["steps"][":stepId"]["$patch"]>[0]["json"];
export const useUpdateStep = (ws: string) =>
  useGoalMutation(
    ws,
    ({ id, stepId, ...json }: StepPatch & { id: string; stepId: string; title?: string }) =>
      call(g[":id"].steps[":stepId"].$patch({ param: { ...P(ws), id, stepId }, json })),
    (_r, v) => (v.done === true ? `Ticked ${v.title ?? "step"}` : v.done === false ? "Step unticked" : "Step saved"),
  );

export const useDeleteStep = (ws: string) =>
  useGoalMutation(
    ws,
    ({ id, stepId }: { id: string; stepId: string }) =>
      call(g[":id"].steps[":stepId"].$delete({ param: { ...P(ws), id, stepId } })),
    () => "Step removed",
  );

export function useReorderSteps(ws: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ids }: { id: string; ids: string[] }) =>
      call(g[":id"].steps.order.$put({ param: { ...P(ws), id }, json: { ids } })),
    onSuccess: (r) => {
      qc.setQueryData(["goals", ws, "detail", r.id], r);
      qc.invalidateQueries({ queryKey: ["goals", ws, "list"] });
    },
    onError: (e) => toast.error(e.message),
  });
}
