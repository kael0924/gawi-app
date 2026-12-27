"use client";
import type { AccountInput, BillInput, DebtInput, LoanInput, SavingsInput, TransactionInput } from "@gawi/validation";
import { keepPreviousData, useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { celebrate } from "@/lib/celebrate";
import { call, client, type InferResponseType } from "@/lib/client";
import { type ToastAction, useXpFeedback } from "@/lib/progress";
import { useQuery } from "@/lib/query";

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

/** action: a button on the saved message (Quick log adds View). */
export function useCreateTx(ws: string, action?: ToastAction) {
  const refresh = useRefresh(ws);
  const xp = useXpFeedback();
  return useMutation({
    mutationFn: (json: TransactionInput) => call(m.transactions.$post({ param: { workspaceId: ws }, json })),
    onSuccess: (r) => {
      refresh();
      if (!xp(r.xp, r.progress ?? undefined, "Logged a transaction", action)) toast.success("Saved", { action });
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

/* ---------- Bills, loans, debts, savings ---------- */
export type Bill = InferResponseType<typeof m.bills.$get, 200>[number];
export type Loan = InferResponseType<typeof m.loans.$get, 200>[number];
export type Debt = InferResponseType<typeof m.debts.$get, 200>[number];
export type SavingsGoal = InferResponseType<typeof m.savings.$get, 200>[number];

export const useBills = (ws: string | undefined) =>
  useQuery({
    queryKey: ["money", ws, "bills"],
    queryFn: () => call(m.bills.$get({ param: { workspaceId: ws! } })),
    enabled: !!ws,
  });
export const useLoans = (ws: string | undefined) =>
  useQuery({
    queryKey: ["money", ws, "loans"],
    queryFn: () => call(m.loans.$get({ param: { workspaceId: ws! } })),
    enabled: !!ws,
  });
export const useLoan = (ws: string | undefined, id: string) =>
  useQuery({
    queryKey: ["money", ws, "loan", id],
    queryFn: () => call(m.loans[":id"].$get({ param: { workspaceId: ws!, id } })),
    enabled: !!ws && !!id,
    retry: false,
  });
export const useDebts = (ws: string | undefined) =>
  useQuery({
    queryKey: ["money", ws, "debts"],
    queryFn: () => call(m.debts.$get({ param: { workspaceId: ws! } })),
    enabled: !!ws,
  });
export const useSavings = (ws: string | undefined) =>
  useQuery({
    queryKey: ["money", ws, "savings"],
    queryFn: () => call(m.savings.$get({ param: { workspaceId: ws! } })),
    enabled: !!ws,
  });

/** One mutation shape for the plan endpoints: refresh the module, say what happened, show XP. */
function usePlanMutation<V, R>(ws: string, fn: (v: V) => Promise<R>, done?: string | ((r: R, v: V) => string)) {
  const refresh = useRefresh(ws);
  const xp = useXpFeedback();
  return useMutation({
    mutationFn: fn,
    onSuccess: (r, v) => {
      refresh();
      const gained = (r as { xp?: number } | null)?.xp ?? 0;
      const label = typeof done === "function" ? done(r, v) : done;
      if (gained > 0)
        xp(gained, (r as { progress?: { totalXp: number; level: number; streak: number } }).progress, label);
      else if (label) toast.success(label);
    },
    onError: (e) => toast.error(e.message),
  });
}

const P = (ws: string) => ({ workspaceId: ws });

export const useSaveBill = (ws: string) =>
  usePlanMutation(
    ws,
    ({ id, ...json }: BillInput & { id?: string }) =>
      id ? call(m.bills[":id"].$patch({ param: { ...P(ws), id }, json })) : call(m.bills.$post({ param: P(ws), json })),
    (_r, v) => (v.type === "income" ? "Income saved" : "Bill saved"),
  );
export const useDeleteBill = (ws: string) =>
  usePlanMutation(ws, (id: string) => call(m.bills[":id"].$delete({ param: { ...P(ws), id } })), "Bill removed");
export const usePayBill = (ws: string) =>
  usePlanMutation(
    ws,
    ({
      id,
      income: _i,
      ...json
    }: {
      id: string;
      amount: number;
      accountId: string;
      paidOn?: string;
      income?: boolean;
    }) => call(m.bills[":id"].pay.$post({ param: { ...P(ws), id }, json })),
    (_r, v) => (v.income ? "Marked received" : "Bill paid"),
  );
export const useSkipBill = (ws: string) =>
  usePlanMutation(
    ws,
    (id: string) => call(m.bills[":id"].skip.$post({ param: { ...P(ws), id } })),
    "Skipped to the next due date",
  );

export const useCreateLoan = (ws: string) =>
  usePlanMutation(ws, (json: LoanInput) => call(m.loans.$post({ param: P(ws), json })), "Loan added");
export const useDeleteLoan = (ws: string) =>
  usePlanMutation(ws, (id: string) => call(m.loans[":id"].$delete({ param: { ...P(ws), id } })), "Loan removed");
export const usePayLoan = (ws: string) =>
  usePlanMutation(
    ws,
    ({ id, ...json }: { id: string; accountId: string; paidOn?: string }) =>
      call(m.loans[":id"].pay.$post({ param: { ...P(ws), id }, json })),
    (r) => {
      if (!r.paidOff) return "Payment recorded";
      celebrate();
      return `${r.name} is paid off. Well done.`;
    },
  );

export const useCreateDebt = (ws: string) =>
  usePlanMutation(ws, (json: DebtInput) => call(m.debts.$post({ param: P(ws), json })), "Debt added");
export const useDeleteDebt = (ws: string) =>
  usePlanMutation(ws, (id: string) => call(m.debts[":id"].$delete({ param: { ...P(ws), id } })), "Debt removed");
export const useDebtPayment = (ws: string) =>
  usePlanMutation(
    ws,
    ({ id, ...json }: { id: string; amount: number; accountId?: string | null; paidOn?: string }) =>
      call(m.debts[":id"].payments.$post({ param: { ...P(ws), id }, json })),
    (r) => {
      if (!r.paidOff) return "Payment recorded";
      if (r.direction === "they_owe") return `${r.person} paid you back in full`;
      celebrate();
      return `You've paid ${r.person} back in full. Well done.`;
    },
  );
export const useDeleteDebtPayment = (ws: string) =>
  usePlanMutation(
    ws,
    ({ id, paymentId }: { id: string; paymentId: string }) =>
      call(m.debts[":id"].payments[":paymentId"].$delete({ param: { ...P(ws), id, paymentId } })),
    "Payment removed",
  );

export const useSaveSavings = (ws: string) =>
  usePlanMutation(
    ws,
    ({ id, ...json }: SavingsInput & { id?: string }) =>
      id
        ? call(m.savings[":id"].$patch({ param: { ...P(ws), id }, json }))
        : call(m.savings.$post({ param: P(ws), json })),
    "Goal saved",
  );
export const useDeleteSavings = (ws: string) =>
  usePlanMutation(ws, (id: string) => call(m.savings[":id"].$delete({ param: { ...P(ws), id } })), "Goal removed");
export const useContribute = (ws: string) =>
  usePlanMutation(
    ws,
    ({ id, ...json }: { id: string; amount: number; madeOn?: string }) =>
      call(m.savings[":id"].contributions.$post({ param: { ...P(ws), id }, json })),
    (_r, v) => (v.amount > 0 ? "Added to the goal" : "Taken out of the goal"),
  );

export type RateRow = InferResponseType<typeof m.rates.$get, 200>[number];
export const useRates = (ws: string | undefined, enabled = true) =>
  useQuery({
    queryKey: ["money", ws, "rates"],
    queryFn: () => call(m.rates.$get({ param: { workspaceId: ws! } })),
    enabled: !!ws && enabled,
  });

/** Your own rate for a currency, or null to go back to the daily one. */
export function useSaveRate(ws: string) {
  const refresh = useRefresh(ws);
  return useMutation({
    mutationFn: (json: { code: string; phpPerUnit: number | null }) =>
      call(m.rates.$put({ param: { workspaceId: ws }, json: json as never })),
    onSuccess: (_r, v) => {
      refresh();
      toast.success(v.phpPerUnit === null ? `Using the daily ${v.code} rate` : `${v.code} rate saved`);
    },
    onError: (e) => toast.error(e.message),
  });
}

/** Show totals per currency, or all in one currency. */
export function useSavePrefs(ws: string) {
  const refresh = useRefresh(ws);
  return useMutation({
    mutationFn: (json: { totals: "separate" | "convert"; currency: string }) =>
      call(m.prefs.$put({ param: { workspaceId: ws }, json: json as never })),
    onSuccess: refresh,
    onError: (e) => toast.error(e.message),
  });
}
