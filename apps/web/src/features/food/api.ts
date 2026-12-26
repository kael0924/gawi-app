"use client";
import type { CustomFoodInput, FoodLogInput, FoodSettingsInput, Meal } from "@gawi/validation";
import { keepPreviousData, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { call, client, type InferResponseType } from "@/lib/client";
import { useXpFeedback } from "@/lib/progress";
import { useQuery } from "@/lib/query";

const f = client.api.w[":workspaceId"].food;
export type FoodDay = InferResponseType<typeof f.day.$get, 200>;
export type LogItem = FoodDay["meals"]["breakfast"]["items"][number];
export type Food = InferResponseType<typeof f.search.$get, 200>["foods"][number];
export type FoodGoals = InferResponseType<typeof f.settings.$get, 200>;

export const useFoodDay = (ws: string | undefined, date: string | undefined) =>
  useQuery({
    queryKey: ["food", ws, "day", date],
    queryFn: () => call(f.day.$get({ param: { workspaceId: ws! }, query: { date: date! } })),
    enabled: !!ws && !!date,
    placeholderData: keepPreviousData,
  });

export const useFoodSearch = (ws: string | undefined, q: string, enabled = true) =>
  useQuery({
    queryKey: ["food", ws, "search", q],
    queryFn: () => call(f.search.$get({ param: { workspaceId: ws! }, query: { q } })),
    enabled: !!ws && enabled,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });

function useRefresh(ws: string) {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ["food", ws] });
}

export function useAddLog(ws: string) {
  const refresh = useRefresh(ws);
  const xp = useXpFeedback();
  return useMutation({
    mutationFn: (json: FoodLogInput) => call(f.logs.$post({ param: { workspaceId: ws }, json })),
    onSuccess: (r) => {
      refresh();
      const undo = { label: "Undo", onClick: () => remove(ws, [r.item.id]).then(refresh, fail) };
      if (r.xp > 0) xp(r.xp, r.progress ?? undefined, `Added ${r.item.name}`);
      else toast.success(`Added ${r.item.name}`, { action: undo });
    },
    onError: fail,
  });
}

const fail = (e: Error) => toast.error(e.message);
const remove = (ws: string, ids: string[]) => call(f.logs.remove.$post({ param: { workspaceId: ws }, json: { ids } }));

function useRestore(ws: string) {
  const refresh = useRefresh(ws);
  return (id: string) => call(f.logs[":id"].restore.$post({ param: { workspaceId: ws, id } })).then(refresh, fail);
}

export function useUpdateLog(ws: string) {
  const refresh = useRefresh(ws);
  return useMutation({
    mutationFn: ({ id, ...json }: { id: string; meal?: Meal; quantity?: number; portionId?: string | null }) =>
      call(f.logs[":id"].$patch({ param: { workspaceId: ws, id }, json })),
    onSuccess: () => {
      refresh();
      toast.success("Saved");
    },
    onError: fail,
  });
}

export function useDeleteLog(ws: string) {
  const refresh = useRefresh(ws);
  const restore = useRestore(ws);
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (item: LogItem) => call(f.logs[":id"].$delete({ param: { workspaceId: ws, id: item.id } })),
    onSuccess: (_r, item) => {
      refresh();
      qc.invalidateQueries({ queryKey: ["progress"] });
      toast(`Removed ${item.name}`, { action: { label: "Undo", onClick: () => restore(item.id) } });
    },
    onError: fail,
  });
}

export function useCopyDay(ws: string) {
  const refresh = useRefresh(ws);
  return useMutation({
    mutationFn: (json: { from: string; to: string }) => call(f.copy.$post({ param: { workspaceId: ws }, json })),
    onSuccess: (r) => {
      refresh();
      if (!r.copied) return toast("Nothing to copy from that day");
      toast.success(`Copied ${r.copied} ${r.copied === 1 ? "item" : "items"}. Check the portions`, {
        action: { label: "Undo", onClick: () => remove(ws, r.ids).then(refresh, fail) },
      });
    },
    onError: fail,
  });
}

export function useCreateFood(ws: string) {
  const refresh = useRefresh(ws);
  return useMutation({
    mutationFn: (json: CustomFoodInput) => call(f.foods.$post({ param: { workspaceId: ws }, json })),
    onSuccess: refresh,
    onError: fail,
  });
}

export function useSaveGoals(ws: string) {
  const refresh = useRefresh(ws);
  return useMutation({
    mutationFn: (json: FoodSettingsInput) => call(f.settings.$put({ param: { workspaceId: ws }, json })),
    onSuccess: () => {
      refresh();
      toast.success("Goals saved");
    },
    onError: fail,
  });
}

export type FoodWeek = InferResponseType<typeof f.week.$get, 200>;
export type FoodBalance = InferResponseType<typeof f.balance.$get, 200>;

/** Eaten against maintenance for the 14 days ending on `end`. */
export const useFoodBalance = (ws: string | undefined, end: string | undefined) =>
  useQuery({
    queryKey: ["food", ws, "balance", end],
    queryFn: () => call(f.balance.$get({ param: { workspaceId: ws! }, query: { end: end! } })),
    enabled: !!ws && !!end,
    placeholderData: keepPreviousData,
  });

/** Saves maintenance calories (and what they were estimated from), keeping the other goals as they are. */
export function useSaveMaintenance(ws: string) {
  const refresh = useRefresh(ws);
  return useMutation({
    mutationFn: async (m: Pick<FoodSettingsInput, "maintenanceKcal" | "bodyProfile">) => {
      const cur = await call(f.settings.$get({ param: { workspaceId: ws } }));
      const { calorieGoal, proteinGoal, carbsGoal, fatGoal } = cur;
      return call(
        f.settings.$put({ param: { workspaceId: ws }, json: { calorieGoal, proteinGoal, carbsGoal, fatGoal, ...m } }),
      );
    },
    onSuccess: () => {
      refresh();
      toast.success("Maintenance saved");
    },
    onError: fail,
  });
}
export type SavedMeal = InferResponseType<typeof f.meals.$get, 200>[number];

export const useFoodWeek = (ws: string | undefined, end: string | undefined) =>
  useQuery({
    queryKey: ["food", ws, "week", end],
    queryFn: () => call(f.week.$get({ param: { workspaceId: ws! }, query: { end: end! } })),
    enabled: !!ws && !!end,
    placeholderData: keepPreviousData,
  });

export const useSavedMeals = (ws: string | undefined, enabled = true) =>
  useQuery({
    queryKey: ["food", ws, "meals"],
    queryFn: () => call(f.meals.$get({ param: { workspaceId: ws! } })),
    enabled: !!ws && enabled,
  });

/** Barcode lookups are one-off reads; errors carry the server's plain message. */
export const lookupBarcode = (ws: string, code: string) =>
  call(f.barcode[":code"].$get({ param: { workspaceId: ws, code } }));

export function useLogSavedMeal(ws: string) {
  const refresh = useRefresh(ws);
  const xp = useXpFeedback();
  return useMutation({
    mutationFn: ({ id, ...json }: { id: string; date: string; meal: Meal }) =>
      call(f.meals[":id"].log.$post({ param: { workspaceId: ws, id }, json })),
    onSuccess: (r) => {
      refresh();
      const label = `Added ${r.name} (${r.items.length} ${r.items.length === 1 ? "item" : "items"})`;
      if (r.xp > 0) xp(r.xp, r.progress ?? undefined, label);
      else
        toast.success(label, {
          action: {
            label: "Undo",
            onClick: () =>
              remove(
                ws,
                r.items.map((i) => i.id),
              ).then(refresh, fail),
          },
        });
    },
    onError: fail,
  });
}

export function useCreateSavedMeal(ws: string) {
  const refresh = useRefresh(ws);
  return useMutation({
    mutationFn: (json: { name: string; date: string; meal: Meal }) =>
      call(f.meals.$post({ param: { workspaceId: ws }, json })),
    onSuccess: (r) => {
      refresh();
      toast.success(`Saved “${r.name}”. Find it under Add food`);
    },
    onError: fail,
  });
}

export function useDeleteSavedMeal(ws: string) {
  const refresh = useRefresh(ws);
  return useMutation({
    mutationFn: (id: string) => call(f.meals[":id"].$delete({ param: { workspaceId: ws, id } })),
    onSuccess: () => {
      refresh();
      toast("Saved meal removed");
    },
    onError: fail,
  });
}

export function useRepeatLog(ws: string) {
  const refresh = useRefresh(ws);
  const xp = useXpFeedback();
  return useMutation({
    mutationFn: ({ id, ...json }: { id: string; date: string; meal: Meal }) =>
      call(f.logs[":id"].repeat.$post({ param: { workspaceId: ws, id }, json })),
    onSuccess: (r) => {
      refresh();
      if (r.xp > 0) xp(r.xp, r.progress ?? undefined, `Added ${r.item.name}`);
      else
        toast.success(`Added ${r.item.name}`, {
          action: { label: "Undo", onClick: () => remove(ws, [r.item.id]).then(refresh, fail) },
        });
    },
    onError: fail,
  });
}
