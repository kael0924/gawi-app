"use client";
import { ArrowLeftRight, Plus, Search, X } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useDeferredValue, useMemo, useState } from "react";
import { DateField } from "@/components/common/date-field";
import { Empty } from "@/components/common/empty";
import { useWorkspace } from "@/components/shell/workspace-context";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { longDate } from "@/lib/format";
import { useToday } from "@/lib/use-today";
import { type Tx, type TxFilters, useAccounts, useCategories, useTransactions } from "./api";
import { Amount } from "./display";
import { MoneyHeader } from "./money-nav";
import { TxDialog } from "./tx-dialog";
import { TxRow } from "./tx-row";

const ALL = "__all";
const KEYS = ["q", "type", "account", "category", "from", "to"] as const;

export function TransactionsView() {
  const { workspace } = useWorkspace();
  const ws = workspace?.id;
  const shared = workspace?.kind === "shared";
  const today = useToday();
  const router = useRouter();
  const params = useSearchParams();
  // Filters live in the URL so a filtered view can be bookmarked or shared.
  const filters = useMemo(() => {
    const f: TxFilters = {};
    for (const k of KEYS) {
      const v = params.get(k);
      if (v) (f as Record<string, string>)[k] = v;
    }
    return f;
  }, [params]);
  const [q, setQ] = useState(filters.q ?? "");
  const deferredQ = useDeferredValue(q.trim());
  const query = { ...filters, q: deferredQ || undefined };
  const tx = useTransactions(ws, query);
  const accounts = useAccounts(ws).data ?? [];
  const categories = useCategories(ws).data ?? [];
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState<Tx | null>(null);

  const set = (k: (typeof KEYS)[number], v: string | undefined) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    router.replace(`/money/transactions${next.size ? `?${next}` : ""}`, { scroll: false });
  };
  const anyFilter = KEYS.some((k) => k !== "q" && filters[k]) || !!deferredQ;
  const items = tx.data?.pages.flatMap((p) => p.items) ?? [];
  const summary = tx.data?.pages[0]?.summary;
  const days = useMemo(() => {
    const out: { day: string; items: Tx[] }[] = [];
    for (const t of items) {
      const last = out[out.length - 1];
      if (last?.day === t.occurredOn) last.items.push(t);
      else out.push({ day: t.occurredOn, items: [t] });
    }
    return out;
  }, [items]);

  const cats = categories.filter((c) => !filters.type || filters.type === "transfer" || c.kind === filters.type);

  return (
    <div className="mx-auto grid w-full min-w-0 max-w-5xl grid-cols-[minmax(0,1fr)] gap-5">
      <MoneyHeader
        title="Transactions"
        actions={
          <Button
            size="sm"
            onClick={() => {
              setEdit(null);
              setOpen(true);
            }}
            disabled={accounts.length === 0}
          >
            <Plus /> Add transaction
          </Button>
        }
      />
      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
        <div className="relative">
          <Search className="-translate-y-1/2 pointer-events-none absolute top-1/2 left-2.5 size-4 text-muted-foreground" />
          <Input
            aria-label="Search transactions"
            placeholder="Search where or notes"
            className="pl-8"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onBlur={() => set("q", q.trim() || undefined)}
          />
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <Select value={filters.type ?? ALL} onValueChange={(v) => set("type", v === ALL ? undefined : v)}>
            <SelectTrigger aria-label="Type" className="w-full sm:w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All types</SelectItem>
              <SelectItem value="expense">Expenses</SelectItem>
              <SelectItem value="income">Income</SelectItem>
              <SelectItem value="transfer">Transfers</SelectItem>
            </SelectContent>
          </Select>
          <Select value={filters.account ?? ALL} onValueChange={(v) => set("account", v === ALL ? undefined : v)}>
            <SelectTrigger aria-label="Account" className="w-full sm:w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All accounts</SelectItem>
              {accounts.map((a) => (
                <SelectItem key={a.id} value={a.id}>
                  {a.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={filters.category ?? ALL}
            onValueChange={(v) => set("category", v === ALL ? undefined : v)}
            disabled={filters.type === "transfer"}
          >
            <SelectTrigger aria-label="Category" className="w-full sm:w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All categories</SelectItem>
              {cats.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="col-span-2 flex items-center gap-2">
            <DateField
              aria-label="From"
              placeholder="From"
              className="w-full sm:w-40"
              value={filters.from ?? ""}
              max={filters.to || today}
              onChange={(v) => set("from", v || undefined)}
              clearable
            />
            <span className="text-muted-foreground text-xs">to</span>
            <DateField
              aria-label="To"
              placeholder="To"
              className="w-full sm:w-40"
              value={filters.to ?? ""}
              min={filters.from}
              onChange={(v) => set("to", v || undefined)}
              clearable
            />
          </div>
        </div>
      </div>

      {summary && (
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground text-sm">
          <span>
            Spent <Amount value={summary.spent} className="text-foreground" />
          </span>
          <span>
            Income <Amount value={summary.income} className="text-ok" />
          </span>
          <span>
            {summary.count === 1 ? "1 transaction" : `${summary.count} transactions`}
            {summary.transfers > 0 &&
              `, ${summary.transfers} ${summary.transfers === 1 ? "transfer" : "transfers"} not counted`}
          </span>
          {anyFilter && (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2"
              onClick={() => {
                setQ("");
                router.replace("/money/transactions", { scroll: false });
              }}
            >
              <X /> Clear filters
            </Button>
          )}
        </p>
      )}

      {!tx.data ? (
        <div className="grid gap-2">
          {Array.from({ length: 6 }, (_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: static placeholders
            <Skeleton key={i} className="h-12 rounded-md" />
          ))}
        </div>
      ) : items.length === 0 ? (
        anyFilter ? (
          <Empty
            icon={Search}
            title="Nothing matches"
            action={
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setQ("");
                  router.replace("/money/transactions", { scroll: false });
                }}
              >
                Clear filters
              </Button>
            }
          >
            No transactions match these filters{deferredQ ? ` and “${deferredQ}”` : ""}.
          </Empty>
        ) : (
          <Empty
            icon={ArrowLeftRight}
            title="No transactions yet"
            action={
              accounts.length > 0 && (
                <Button
                  size="sm"
                  onClick={() => {
                    setEdit(null);
                    setOpen(true);
                  }}
                >
                  <Plus /> Add transaction
                </Button>
              )
            }
          >
            {accounts.length
              ? "Log what you spend and earn. Transfers between your accounts are kept apart from spending."
              : "Add an account on the Overview first."}
          </Empty>
        )
      ) : (
        <div className="grid gap-4">
          {days.map((d) => {
            const net = d.items.reduce(
              (s, t) => s + (t.type === "income" ? t.amount : t.type === "expense" ? -t.amount : 0),
              0,
            );
            return (
              <Card key={d.day} className="gap-0 p-0">
                <div className="flex items-center justify-between border-b px-4 py-2 text-muted-foreground text-xs">
                  <span className="font-medium text-foreground">{d.day === today ? "Today" : longDate(d.day)}</span>
                  <Amount value={net} sign />
                </div>
                <ul className="divide-y">
                  {d.items.map((t) => (
                    <TxRow
                      key={t.id}
                      tx={t}
                      today={today}
                      onOpen={() => {
                        setEdit(t);
                        setOpen(true);
                      }}
                    />
                  ))}
                </ul>
              </Card>
            );
          })}
          {tx.hasNextPage && (
            <Button
              variant="outline"
              className="justify-self-center"
              onClick={() => tx.fetchNextPage()}
              disabled={tx.isFetchingNextPage}
            >
              {tx.isFetchingNextPage ? "Loading…" : "Load more"}
            </Button>
          )}
        </div>
      )}
      {ws && (
        <TxDialog
          ws={ws}
          shared={shared}
          tx={edit}
          defaults={{ accountId: filters.account }}
          open={open}
          onOpenChange={setOpen}
        />
      )}
    </div>
  );
}
