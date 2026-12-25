"use client";
import type { AccountInput, TransactionInput } from "@gawi/validation";
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { call, client, type InferResponseType } from "@/lib/client";
import { useXpFeedback } from "@/lib/progress";

const m = client.api.w[":workspaceId"].money;
export type Overview = InferResponseType<typeof m.overview.$get, 200>;
export type Account = InferResponseType<typeof m.accounts.$get, 200>[number];
export type Category = InferResponseType<typeof m.categories.$get, 200>[number];
export type Tx = InferResponseType<typeof m.transactions.$get, 200>["items"][number];
export type Budget = InferResponseType<typeof m.budgets.$get, 200>[number];
export type Institution = InferResponseType<typeof m.institutions.$get, 200>[number];
export type TxFilters = {
  q?: string;
  account?: string;
  category?: string;
  type?: "expense" | "income" | "transfer";
  from?: string;
  to?: string;
};

export const useOverview = (ws: string | undefined, month?: string) =>
  useQuery({
    queryKey: ["money", ws, "overview", month ?? ""],
    queryFn: () => call(m.overview.$get({ param: { workspaceId: ws! }, query: month ? { month } : {} })),
    enabled: !!ws,
    placeholderData: keepPreviousData,
  });

export const useAccounts = (ws: string | undefined, archived = false) =>
  useQuery({
    queryKey: ["money", ws, "accounts", archived],
    queryFn: () => call(m.accounts.$get({ param: { workspaceId: ws! }, query: archived ? { archived: "1" } : {} })),
    enabled: !!ws,
  });

export const useCategories = (ws: string | undefined) =>
  useQuery({
    queryKey: ["money", ws, "categories"],
    queryFn: () => call(m.categories.$get({ param: { workspaceId: ws! } })),
    enabled: !!ws,
    staleTime: 5 * 60_000,
  });

export const useInstitutions = (ws: string | undefined) =>
  useQuery({
    queryKey: ["institutions"],
    queryFn: () => call(m.institutions.$get({ param: { workspaceId: ws! }, query: {} })),
    enabled: !!ws,
    staleTime: Number.POSITIVE_INFINITY,
  });

export const useBudgets = (ws: string | undefined, month?: string) =>
  useQuery({
    queryKey: ["money", ws, "budgets", month ?? ""],
    queryFn: () => call(m.budgets.$get({ param: { workspaceId: ws! }, query: month ? { month } : {} })),
    enabled: !!ws,
    placeholderData: keepPreviousData,
  });

export const useTransactions = (ws: string | undefined, f: TxFilters) =>
  useInfiniteQuery({
    queryKey: ["money", ws, "transactions", f],
    queryFn: ({ pageParam }) =>
      call(
        m.transactions.$get({
          param: { workspaceId: ws! },
          query: { ...f, limit: "50", ...(pageParam ? { cursor: pageParam } : {}) },
        }),
      ),
    initialPageParam: "",
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: !!ws,
    placeholderData: keepPreviousData,
  });

/** Every money change can move balances, totals and budgets, so refresh the whole module. */
function useRefresh(ws: string) {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ["money", ws] });
}

export function useCreateTx(ws: string) {
  const refresh = useRefresh(ws);
  const xp = useXpFeedback();
  return useMutation({
    mutationFn: (json: TransactionInput) => call(m.transactions.$post({ param: { workspaceId: ws }, json })),
    onSuccess: (r) => {
      refresh();
      if (r.xp > 0) xp(r.xp, r.progress ?? undefined, "Logged a transaction");
      else toast.success("Saved");
    },
    onError: (e) => toast.error(e.message),
  });
}

export function useUpdateTx(ws: string) {
  const refresh = useRefresh(ws);
  return useMutation({
    mutationFn: ({ id, ...json }: Partial<TransactionInput> & { id: string }) =>
      call(m.transactions[":id"].$patch({ param: { workspaceId: ws, id }, json })),
    onSuccess: () => {
      refresh();
      toast.success("Saved");
    },
    onError: (e) => toast.error(e.message),
  });
}

export function useDeleteTx(ws: string) {
  const refresh = useRefresh(ws);
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => call(m.transactions[":id"].$delete({ param: { workspaceId: ws, id } })),
    onSuccess: (_r, id) => {
      refresh();
      qc.invalidateQueries({ queryKey: ["progress"] });
      toast("Transaction deleted", {
        action: {
          label: "Undo",
          onClick: () =>
            call(m.transactions[":id"].restore.$post({ param: { workspaceId: ws, id } })).then(refresh, (e: Error) =>
              toast.error(e.message),
            ),
        },
      });
    },
    onError: (e) => toast.error(e.message),
  });
}

export function useCreateAccount(ws: string) {
  const refresh = useRefresh(ws);
  return useMutation({
    mutationFn: (json: AccountInput) => call(m.accounts.$post({ param: { workspaceId: ws }, json })),
    onSuccess: (a) => {
      refresh();
      toast.success(`${a.name} added`);
    },
    onError: (e) => toast.error(e.message),
  });
}

export function useUpdateAccount(ws: string) {
  const refresh = useRefresh(ws);
  return useMutation({
    mutationFn: ({ id, ...json }: Partial<AccountInput> & { id: string; archived?: boolean }) =>
      call(m.accounts[":id"].$patch({ param: { workspaceId: ws, id }, json })),
    onSuccess: refresh,
    onError: (e) => toast.error(e.message),
  });
}

export function useDeleteAccount(ws: string) {
  const refresh = useRefresh(ws);
  return useMutation({
    mutationFn: (id: string) => call(m.accounts[":id"].$delete({ param: { workspaceId: ws, id } })),
    onSuccess: refresh,
    onError: (e) => toast.error(e.message),
  });
}

export function useCreateCategory(ws: string) {
  const refresh = useRefresh(ws);
  return useMutation({
    mutationFn: (json: { name: string; kind: "expense" | "income" }) =>
      call(m.categories.$post({ param: { workspaceId: ws }, json })),
    onSuccess: refresh,
    onError: (e) => toast.error(e.message),
  });
}

export function useSaveBudget(ws: string) {
  const refresh = useRefresh(ws);
  return useMutation({
    mutationFn: (b: { id?: string; categoryId: string; monthlyLimit: number }) =>
      b.id
        ? call(
            m.budgets[":id"].$patch({ param: { workspaceId: ws, id: b.id }, json: { monthlyLimit: b.monthlyLimit } }),
          )
        : call(
            m.budgets.$post({
              param: { workspaceId: ws },
              json: { categoryId: b.categoryId, monthlyLimit: b.monthlyLimit },
            }),
          ),
    onSuccess: () => {
      refresh();
      toast.success("Budget saved");
    },
    onError: (e) => toast.error(e.message),
  });
}

export function useDeleteBudget(ws: string) {
  const refresh = useRefresh(ws);
  return useMutation({
    mutationFn: (id: string) => call(m.budgets[":id"].$delete({ param: { workspaceId: ws, id } })),
    onSuccess: refresh,
    onError: (e) => toast.error(e.message),
  });
}
