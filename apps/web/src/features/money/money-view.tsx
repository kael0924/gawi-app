"use client";
import { ACCOUNT_KIND_LABEL, formatPesos } from "@gawi/validation";
import {
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  MoreHorizontal,
  Plus,
  TrendingDown,
  TrendingUp,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { Empty } from "@/components/common/empty";
import { MoneyOverviewBody } from "@/components/common/skeletons";
import { useWorkspace } from "@/components/shell/workspace-context";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useToday } from "@/lib/use-today";
import { cn } from "@/lib/utils";
import { AccountDialog } from "./account-dialog";
import {
  type Account,
  type Overview,
  type Tx,
  useBills,
  useDeleteAccount,
  useLoans,
  useOverview,
  useUpdateAccount,
} from "./api";
import { BillIcon } from "./biller";
import { dueText } from "./bills-view";
import {
  ACCOUNT_GROUPS,
  Amount,
  Bar,
  logoFor,
  Monogram,
  monthName,
  pesos,
  shiftMonth,
  totalsByCurrency,
} from "./display";
import { MoneyHeader } from "./money-nav";
import { BillDialog } from "./plan-dialogs";
import { RatesList, TotalsCard } from "./totals";
import { TxDialog } from "./tx-dialog";
import { TxRow } from "./tx-row";

export function MoneyView() {
  const { workspace } = useWorkspace();
  const ws = workspace?.id;
  const shared = workspace?.kind === "shared";
  const today = useToday();
  const [month, setMonth] = useState<string | undefined>();
  const ym = month ?? today.slice(0, 7);
  const ov = useOverview(ws, month);
  const [acctOpen, setAcctOpen] = useState(false);
  const [editAcct, setEditAcct] = useState<Account | null>(null);
  const [txOpen, setTxOpen] = useState(false);
  const [editTx, setEditTx] = useState<Tx | null>(null);
  // A loan account whose monthly payments are being added in Bills, so each one comes off its balance.
  const [payTo, setPayTo] = useState<{ id: string; name: string } | null>(null);
  const suggestPayments = (a: { id: string; name: string; kind: string }) => {
    if (a.kind !== "loan" && a.kind !== "bnpl") return;
    toast(`Add the monthly payments for ${a.name}?`, {
      description: "Put them in Bills and loans. Each payment then comes off this balance.",
      duration: 15000,
      action: { label: "Add payments", onClick: () => setPayTo({ id: a.id, name: a.name }) },
    });
  };

  const actions = (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={() => {
          setEditAcct(null);
          setAcctOpen(true);
        }}
      >
        <Plus /> Add account
      </Button>
      <Button
        size="sm"
        onClick={() => {
          setEditTx(null);
          setTxOpen(true);
        }}
        disabled={!ov.data?.accounts.length}
      >
        <Plus /> Add transaction
      </Button>
    </>
  );

  return (
    <div className="mx-auto grid w-full min-w-0 max-w-5xl grid-cols-[minmax(0,1fr)] gap-6">
      <MoneyHeader
        title={shared ? `${workspace?.name ?? "Shared"} money` : "Money"}
        sub={shared ? "Shared with everyone in this workspace" : "Only you can see this"}
        actions={actions}
      />
      {!ws || !ov.data ? (
        <OverviewSkeleton />
      ) : ov.data.accounts.length === 0 ? (
        <Empty
          icon={Wallet}
          title="No accounts yet"
          action={
            <Button size="sm" onClick={() => setAcctOpen(true)}>
              <Plus /> Add your first account
            </Button>
          }
        >
          Add your wallet, GCash, Maya or a bank account with its balance today. Then log what you spend, and Gawi keeps
          the totals.
        </Empty>
      ) : (
        <Body
          data={ov.data}
          ym={ym}
          current={ym === today.slice(0, 7)}
          onMonth={(n) => setMonth(shiftMonth(ym, n))}
          onEditAccount={(a) => {
            setEditAcct(a);
            setAcctOpen(true);
          }}
          onAddTx={() => {
            setEditTx(null);
            setTxOpen(true);
          }}
          onOpenTx={(t) => {
            setEditTx(t);
            setTxOpen(true);
          }}
          onAddPayments={setPayTo}
          ws={ws}
        />
      )}
      {ws && (
        <AccountDialog
          ws={ws}
          shared={shared}
          account={editAcct}
          open={acctOpen}
          onOpenChange={setAcctOpen}
          onCreated={suggestPayments}
        />
      )}
      {ws && <BillDialog ws={ws} payTo={payTo} open={!!payTo} onOpenChange={(o) => !o && setPayTo(null)} />}
      {ws && <TxDialog ws={ws} shared={shared} tx={editTx} open={txOpen} onOpenChange={setTxOpen} />}
    </div>
  );
}

function Body({
  ws,
  data,
  ym,
  current,
  onMonth,
  onEditAccount,
  onAddTx,
  onOpenTx,
  onAddPayments,
}: {
  ws: string;
  onAddPayments: (a: { id: string; name: string }) => void;
  data: Overview;
  ym: string;
  current: boolean;
  onMonth: (n: number) => void;
  onEditAccount: (a: Account) => void;
  onAddTx: () => void;
  onOpenTx: (t: Tx) => void;
}) {
  // The spending card follows the totals choice: the first group is pesos, or the one currency chosen.
  const main = data.groups[0]!;
  const { spent, income, lastSpent: last, currency } = main;
  const others = data.groups.slice(1).filter((g) => g.spent > 0 || g.income > 0);
  const diff = last > 0 ? Math.round(((spent - last) / last) * 100) : null;
  const max = Math.max(spent, last, 1);
  const topCat = Math.max(...data.categories.map((c) => c.spent), 1);
  const lastName = monthName(shiftMonth(ym, -1));

  return (
    <>
      <div className="grid gap-4 md:grid-cols-2">
        <TotalsCard data={data} ym={ym} current={current} onEditAccount={onEditAccount} />
        <Card className="gap-3 p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-muted-foreground text-sm">Spent in {monthName(ym, { year: !current })}</p>
            <div className="flex">
              <Button
                variant="ghost"
                size="icon"
                className="size-7"
                aria-label="Previous month"
                onClick={() => onMonth(-1)}
              >
                <ChevronLeft />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="size-7"
                aria-label="Next month"
                disabled={current}
                onClick={() => onMonth(1)}
              >
                <ChevronRight />
              </Button>
            </div>
          </div>
          <Amount value={spent} currency={currency} className="font-sans font-semibold text-3xl tracking-tight" />
          {diff !== null ? (
            <p className={cn("flex items-center gap-1.5 text-sm", diff <= 0 ? "text-ok" : "text-warn")}>
              {diff <= 0 ? <TrendingDown className="size-4" /> : <TrendingUp className="size-4" />}
              {diff === 0
                ? `Same as ${lastName}${current ? " so far" : ""}`
                : `${Math.abs(diff)}% ${diff < 0 ? "less" : "more"} than ${lastName}${current ? " so far" : ""}`}
            </p>
          ) : (
            <p className="text-muted-foreground text-sm">Nothing spent in {lastName} to compare with.</p>
          )}
          <div className="grid gap-1.5 text-xs">
            <div className="grid grid-cols-[5.5rem_1fr_auto] items-center gap-2">
              <span className="text-muted-foreground">{monthName(ym)}</span>
              <Bar pct={(spent / max) * 100} />
              <Amount value={spent} currency={currency} />
            </div>
            <div className="grid grid-cols-[5.5rem_1fr_auto] items-center gap-2">
              <span className="text-muted-foreground">{lastName}</span>
              <Bar pct={(last / max) * 100} muted />
              <Amount value={last} currency={currency} />
            </div>
          </div>
          <p className="text-muted-foreground text-xs">
            Income <Amount value={income} currency={currency} className="text-foreground" /> · transfers and card
            payments are not counted.
          </p>
          {others.map((g) => (
            <p key={g.currency} className="text-muted-foreground text-xs">
              From {g.currency} accounts: spent{" "}
              <Amount value={g.spent} currency={g.currency} className="text-foreground" />, income{" "}
              <Amount value={g.income} currency={g.currency} className="text-foreground" />
            </p>
          ))}
        </Card>
      </div>

      {data.shared && <WhoPaid data={data} ym={ym} />}

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        {/* Accounts on the left; this month, what is due and recent activity on the right, so both columns fill. */}
        <div className="grid min-w-0 gap-4">
          <Accounts
            ws={ws}
            overview={data}
            accounts={data.accounts}
            onEdit={onEditAccount}
            onAddPayments={onAddPayments}
          />
        </div>
        <div className="grid min-w-0 gap-4">
          <Card className="gap-0 p-0">
            <div className="flex items-center justify-between gap-2 p-4 pb-2">
              <div>
                <h2 className="font-medium">Spending by category</h2>
                <p className="text-muted-foreground text-xs">{monthName(ym, { year: !current })}</p>
              </div>
              <Button asChild variant="ghost" size="sm">
                <Link href="/money/budgets">Budgets</Link>
              </Button>
            </div>
            {data.categories.length === 0 ? (
              <p className="px-4 pb-5 text-muted-foreground text-sm">No spending logged this month.</p>
            ) : (
              <ul className="grid gap-2.5 px-4 pt-1 pb-4">
                {data.categories.slice(0, 8).map((c) => {
                  const over = c.limit !== null && c.spent > c.limit;
                  return (
                    <li
                      key={c.categoryId ?? "none"}
                      className="grid grid-cols-[minmax(0,8rem)_1fr_auto] items-center gap-3 text-sm"
                    >
                      <span className="truncate">{c.name}</span>
                      <Bar pct={(c.spent / topCat) * 100} over={over} />
                      <span className="text-right">
                        <Amount value={c.spent} className={over ? "text-destructive" : undefined} />
                        {over && <span className="block text-destructive text-xs">Over budget</span>}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
          <Card className="gap-0 p-0">
            <div className="flex items-center justify-between gap-2 p-4 pb-1">
              <div>
                <h2 className="font-medium">Upcoming</h2>
                <p className="text-muted-foreground text-xs">Bills and loan payments in the next 14 days</p>
              </div>
              <Button asChild variant="ghost" size="sm">
                <Link href="/money/bills">View all</Link>
              </Button>
            </div>
            {data.upcoming.length === 0 ? (
              <p className="px-4 pb-4 text-muted-foreground text-sm">Nothing due in the next 14 days.</p>
            ) : (
              <ul className="divide-y pb-1">
                {data.upcoming.slice(0, 5).map((u) => (
                  <li key={`${u.kind}-${u.id}`} className="flex items-center gap-3 px-4 py-2.5">
                    <BillIcon name={u.name} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-sm">{u.name}</span>
                      <span
                        className={cn(
                          "block truncate text-xs",
                          u.due < data.today ? "text-destructive" : "text-muted-foreground",
                        )}
                      >
                        {dueText(u.due, data.today)}
                        {u.kind === "loan" ? " · loan payment" : ""}
                      </span>
                    </span>
                    <span className="text-right text-sm">
                      <Amount value={u.amount} />
                      {u.usual && <span className="block text-muted-foreground text-xs">usual amount</span>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card className="gap-0 p-0">
            <div className="flex items-center justify-between gap-2 p-4 pb-1">
              <h2 className="font-medium">Recent</h2>
              <Button asChild variant="ghost" size="sm">
                <Link href="/money/transactions">View all</Link>
              </Button>
            </div>
            {data.recent.length === 0 ? (
              <div className="grid justify-items-start gap-2 px-4 pb-5 text-muted-foreground text-sm">
                Nothing logged yet.
                <Button size="sm" variant="outline" onClick={onAddTx}>
                  <Plus /> Add transaction
                </Button>
              </div>
            ) : (
              <ul className="divide-y pb-1">
                {data.recent.map((t) => (
                  <TxRow
                    key={t.id}
                    tx={t}
                    today={data.today}
                    onOpen={() => onOpenTx(t)}
                    compact
                    shared={!!data.shared}
                  />
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}

function WhoPaid({ data, ym }: { data: Overview; ym: string }) {
  const members = data.shared?.members ?? [];
  const top = Math.max(...members.map((m) => m.paid), 1);
  const owes = members.filter((m) => m.net < 0).sort((a, b) => a.net - b.net);
  const owed = members.filter((m) => m.net > 0).sort((a, b) => b.net - a.net);
  return (
    <Card className="gap-3 p-5">
      <div>
        <h2 className="font-medium">Who paid in {monthName(ym)}</h2>
        <p className="text-muted-foreground text-xs">Shared spending, split evenly between {members.length} members</p>
      </div>
      <ul className="grid gap-2">
        {members.map((m) => (
          <li key={m.id} className="grid grid-cols-[minmax(0,8rem)_1fr_auto] items-center gap-3 text-sm">
            <span className="truncate">{m.name}</span>
            <Bar pct={(m.paid / top) * 100} />
            <Amount value={m.paid} />
          </li>
        ))}
      </ul>
      <p className="rounded-md bg-muted px-3 py-2 text-sm">
        {owes.length === 0 || owed.length === 0
          ? "Everyone paid their share."
          : owes.length === 1 && owed.length === 1
            ? `${owes[0]!.name} owes ${owed[0]!.name} ${pesos(-owes[0]!.net)} to even it out.`
            : `${owes.map((m) => `${m.name} ${pesos(-m.net)}`).join(", ")} short of an even share.`}
      </p>
    </Card>
  );
}

function Accounts({
  ws,
  overview,
  accounts,
  onEdit,
  onAddPayments,
}: {
  ws: string;
  overview: Overview;
  accounts: Account[];
  onEdit: (a: Account) => void;
  onAddPayments: (a: { id: string; name: string }) => void;
}) {
  const bills = useBills(ws).data ?? [];
  const loans = useLoans(ws).data ?? [];
  /** What pays this loan account down: a bill or a loan plan linked to it. */
  const plan = (id: string) => {
    const b = bills.find((x) => x.payToAccountId === id);
    if (b) return `${pesos(b.amount)} ${b.repeatText.toLowerCase()} in Bills`;
    const l = loans.find((x) => x.payToAccountId === id);
    return l ? `${pesos(l.payment)} a month in Loans` : null;
  };
  const update = useUpdateAccount(ws);
  const del = useDeleteAccount(ws);
  const [confirm, setConfirm] = useState<Account | null>(null);
  return (
    <Card className="min-w-0 gap-0 p-0">
      <div className="p-4 pb-2">
        <h2 className="font-medium">Accounts</h2>
        <p className="text-muted-foreground text-xs">
          {accounts.length === 1 ? "1 account" : `${accounts.length} accounts`}
        </p>
      </div>
      {ACCOUNT_GROUPS.map((g) => {
        const items = accounts.filter((a) => (g.kinds as readonly string[]).includes(a.kind));
        if (!items.length) return null;
        // Credit and loans show what you owe as a plain amount, never as a minus.
        const owes = items.every((a) => a.liability);
        const total = totalsByCurrency(owes ? items.map((a) => ({ ...a, balance: -a.balance })) : items);
        return (
          <section key={g.label} aria-label={g.label}>
            <div className="flex items-center justify-between border-t bg-muted/40 px-4 py-1.5 text-muted-foreground text-xs">
              <span>{g.label}</span>
              <span className="tabular-nums">{owes ? `You owe ${total}` : total}</span>
            </div>
            <ul className="divide-y">
              {items.map((a) => (
                <li key={a.id} className="flex items-center gap-3 px-4 py-2.5">
                  <Monogram
                    text={a.institution?.short ?? a.name.slice(0, 2).toUpperCase()}
                    logo={logoFor(a.institution?.id, a.name)}
                  />
                  <button type="button" className="min-w-0 flex-1 text-left" onClick={() => onEdit(a)}>
                    <span className="block truncate font-medium text-sm">{a.name}</span>
                    <span className="block truncate text-muted-foreground text-xs">
                      {a.liability ? "You owe" : ACCOUNT_KIND_LABEL[a.kind as keyof typeof ACCOUNT_KIND_LABEL]}
                      {a.institution && a.institution.name !== a.name ? ` · ${a.institution.name}` : ""}
                    </span>
                  </button>
                  <div className="grid shrink-0 justify-items-end">
                    {a.liability ? (
                      a.balance > 0 ? (
                        <span className="text-sm tabular-nums">
                          {formatPesos(a.balance, { currency: a.currency })}
                          <span className="text-muted-foreground text-xs"> paid ahead</span>
                        </span>
                      ) : (
                        <Amount value={-a.balance} currency={a.currency} className="text-sm" />
                      )
                    ) : (
                      <Amount
                        value={a.balance}
                        currency={a.currency}
                        className={cn("text-sm", a.balance < 0 && "text-warn")}
                      />
                    )}
                    {!a.liability && a.balance < 0 && (
                      <span className="text-warn text-xs">Below zero: check its starting balance</span>
                    )}
                    {a.currency !== "PHP" && a.balanceBase !== null && (
                      <span className="text-muted-foreground text-xs tabular-nums">
                        ≈ {pesos(a.liability ? Math.abs(a.balanceBase) : a.balanceBase)}
                      </span>
                    )}
                    {(a.kind === "loan" || a.kind === "bnpl") &&
                      a.balance < 0 &&
                      (plan(a.id) ? (
                        <span className="max-w-40 truncate text-muted-foreground text-xs">{plan(a.id)}</span>
                      ) : (
                        <button
                          type="button"
                          className="text-primary text-xs underline-offset-4 hover:underline"
                          onClick={() => onAddPayments({ id: a.id, name: a.name })}
                        >
                          Add monthly payments
                        </button>
                      ))}
                  </div>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" className="size-7" aria-label={`More for ${a.name}`}>
                        <MoreHorizontal />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => onEdit(a)}>Edit</DropdownMenuItem>
                      <DropdownMenuItem asChild>
                        <Link href={`/money/transactions?account=${a.id}`}>
                          <ArrowLeftRight /> Transactions
                        </Link>
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onSelect={() => update.mutate({ id: a.id, archived: true })}>
                        Archive
                      </DropdownMenuItem>
                      <DropdownMenuItem variant="destructive" onSelect={() => setConfirm(a)}>
                        Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={`Delete ${confirm?.name ?? "account"}?`}
        description="Only accounts with no transactions can be deleted. Archive it to hide it and keep its history."
        confirmLabel="Delete"
        onConfirm={() => confirm && del.mutate(confirm.id)}
      />
      <RatesList ws={ws} data={overview} />
    </Card>
  );
}

function OverviewSkeleton() {
  return <MoneyOverviewBody />;
}
