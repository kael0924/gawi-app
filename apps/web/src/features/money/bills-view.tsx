"use client";
import { CalendarClock, Check, HandCoins, Landmark, MoreHorizontal, Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { useWorkspace } from "@/components/shell/workspace-context";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { shortDate } from "@/lib/format";
import { useToday } from "@/lib/use-today";
import { cn } from "@/lib/utils";
import {
  type Bill,
  type Debt,
  type Loan,
  type Tx,
  useAccounts,
  useBills,
  useDebts,
  useDeleteBill,
  useDeleteDebt,
  useDeleteDebtPayment,
  useDeleteLoan,
  useLoans,
  useOverview,
  useSkipBill,
  useTransactions,
} from "./api";
import { BillIcon } from "./biller";
import { Amount, Bar, logoFor, Monogram, pesos } from "./display";
import { MoneyHeader } from "./money-nav";
import { BillDialog, DebtDialog, DebtPaymentDialog, LoanDialog, PayBillDialog, PayLoanDialog } from "./plan-dialogs";
import { TxDialog } from "./tx-dialog";
import { TxRow } from "./tx-row";

/** When income is expected: "today", "tomorrow", "in 5 days", or how late it is. */
export const comingText = (due: string, today: string) => {
  const n = Math.round((Date.parse(due) - Date.parse(today)) / 864e5);
  if (n < 0) return n === -1 ? "1 day late" : `${-n} days late`;
  return n === 0 ? "expected today" : n === 1 ? "expected tomorrow" : `expected in ${n} days`;
};

export const dueText = (due: string, today: string) => {
  const n = Math.round((Date.parse(due) - Date.parse(today)) / 864e5);
  if (n < 0) return n === -1 ? "overdue by 1 day" : `overdue by ${-n} days`;
  return n === 0 ? "due today" : n === 1 ? "due tomorrow" : `due in ${n} days`;
};

function Section({
  title,
  sub,
  action,
  children,
}: {
  title: string;
  sub: string;
  action: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Card className="min-w-0 gap-0 p-0">
      <div className="flex items-start justify-between gap-2 p-4 pb-2">
        <div>
          <h2 className="font-medium">{title}</h2>
          <p className="text-muted-foreground text-xs">{sub}</p>
        </div>
        {action}
      </div>
      {children}
    </Card>
  );
}

const Empty = ({ icon: Icon, text }: { icon: typeof Landmark; text: string }) => (
  <div className="flex items-center gap-3 border-t px-4 py-5 text-muted-foreground text-sm">
    <Icon className="size-4 shrink-0" />
    {text}
  </div>
);

/** Bills and loans, or (mode "income") the Income tab: the same schedules, for money coming in. */
export function BillsView({ mode = "bills" }: { mode?: "bills" | "income" }) {
  const { workspace } = useWorkspace();
  const ws = workspace?.id ?? "";
  const today = useToday();
  const bills = useBills(ws || undefined);
  const loans = useLoans(ws || undefined);
  const debts = useDebts(ws || undefined);
  const hasAccounts = (useAccounts(ws || undefined).data?.length ?? 0) > 0;
  const [dlg, setDlg] = useState<null | "bill" | "loan" | "debt" | "pay-bill" | "pay-loan" | "pay-debt">(null);
  const [bill, setBill] = useState<Bill | null>(null);
  // What a new entry is: a bill, or recurring income (salary).
  const [newType, setNewType] = useState<"expense" | "income">("expense");
  const [loan, setLoan] = useState<Loan | null>(null);
  const [debt, setDebt] = useState<Debt | null>(null);
  const [confirm, setConfirm] = useState<null | { title: string; run: () => void }>(null);
  const delBill = useDeleteBill(ws);
  const skip = useSkipBill(ws);
  const delLoan = useDeleteLoan(ws);
  const delDebt = useDeleteDebt(ws);
  const delPayment = useDeleteDebtPayment(ws);
  const close = (o: boolean) => !o && setDlg(null);

  const dueSoon = (bills.data ?? []).filter(
    (b) => b.type === "expense" && b.nextDue && b.nextDue <= addDays(today, 14),
  );
  const loanLeft = (loans.data ?? []).reduce((s, l) => s + l.remaining, 0);
  const owedToYou = (debts.data ?? []).filter((d) => d.direction === "they_owe").reduce((s, d) => s + d.left, 0);
  const youOwe = (debts.data ?? []).filter((d) => d.direction === "i_owe").reduce((s, d) => s + d.left, 0);

  const billSection = (type: "expense" | "income") => {
    const income = type === "income";
    const list = (bills.data ?? []).filter((b) => b.type === type);
    return (
      <Section
        title={income ? "Recurring income" : "Recurring bills"}
        sub={
          income
            ? "Salary, allowance, reimbursements. You confirm what arrived."
            : "Usual amounts. You confirm the real one."
        }
        action={
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setBill(null);
              setNewType(type);
              setDlg("bill");
            }}
          >
            <Plus /> Add
          </Button>
        }
      >
        {!bills.data ? (
          <Skeleton className="m-4 h-16" />
        ) : list.length === 0 ? (
          <Empty
            icon={income ? HandCoins : CalendarClock}
            text={
              income
                ? "No recurring income yet. Add your salary to see when it comes in."
                : "No bills yet. Add Meralco, internet or rent to see what's due."
            }
          />
        ) : (
          <ul className="divide-y border-t">
            {list.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
                {income ? <Monogram cash /> : <BillIcon name={b.name} />}
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-sm">{b.name}</p>
                  <p className={cn("text-xs", b.overdue && !income ? "text-destructive" : "text-muted-foreground")}>
                    {b.nextDue
                      ? `${shortDate(b.nextDue)}, ${income ? comingText(b.nextDue, today) : dueText(b.nextDue, today)}`
                      : income
                        ? "No more pay dates"
                        : "No more due dates"}{" "}
                    · usually {pesos(b.amount, { currency: b.currency })}
                  </p>
                  {b.lastPaid && (
                    <p className="truncate text-muted-foreground text-xs">
                      {income ? "Last received" : "Last paid"}{" "}
                      {income ? pesos(b.lastPaid.own, { currency: b.lastPaid.currency }) : pesos(b.lastPaid.amount)} on{" "}
                      {shortDate(b.lastPaid.on)} {income ? "in" : "from"} {b.lastPaid.account}
                    </p>
                  )}
                </div>
                {b.nextDue && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="order-last ml-11 w-[calc(100%-2.75rem)] sm:order-none sm:ml-0 sm:w-auto"
                    disabled={!hasAccounts}
                    onClick={() => {
                      setBill(b);
                      setDlg("pay-bill");
                    }}
                  >
                    {income ? "Mark received" : "Mark paid"}
                  </Button>
                )}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" className="size-7" aria-label={`More for ${b.name}`}>
                      <MoreHorizontal />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem
                      onSelect={() => {
                        setBill(b);
                        setDlg("bill");
                      }}
                    >
                      Edit
                    </DropdownMenuItem>
                    {b.nextDue && <DropdownMenuItem onSelect={() => skip.mutate(b.id)}>Skip this one</DropdownMenuItem>}
                    <DropdownMenuItem
                      variant="destructive"
                      onSelect={() => setConfirm({ title: `Remove ${b.name}?`, run: () => delBill.mutate(b.id) })}
                    >
                      Remove
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </li>
            ))}
          </ul>
        )}
      </Section>
    );
  };

  // Income tab: what came in this month and recently, beside the schedules.
  const incomeMode = mode === "income";
  const overview = useOverview(incomeMode && ws ? ws : undefined);
  const received = useTransactions(incomeMode && ws ? ws : undefined, { type: "income" });
  const [editTx, setEditTx] = useState<Tx | null>(null);
  const recurringIncome = (bills.data ?? []).filter((b) => b.type === "income");
  const expected = recurringIncome.filter((b) => b.nextDue && b.nextDue <= addDays(today, 14));
  const nextPay = recurringIncome
    .map((b) => b.nextDue)
    .filter((d): d is string => !!d)
    .sort()[0];
  const recent = (received.data?.pages[0]?.items ?? []).slice(0, 8);
  const expectedByCur = new Map<string, number>();
  for (const b of expected) expectedByCur.set(b.currency, (expectedByCur.get(b.currency) ?? 0) + b.amount);
  const expectedText = expectedByCur.size
    ? [...expectedByCur].map(([currency, v]) => pesos(v, { currency })).join(" + ")
    : pesos(0);

  const dialogs = (
    <>
      {ws && (
        <>
          <BillDialog ws={ws} bill={bill} type={newType} open={dlg === "bill"} onOpenChange={close} />
          <PayBillDialog ws={ws} bill={bill} open={dlg === "pay-bill"} onOpenChange={close} />
          <LoanDialog ws={ws} open={dlg === "loan"} onOpenChange={close} />
          <PayLoanDialog ws={ws} loan={loan} open={dlg === "pay-loan"} onOpenChange={close} />
          <DebtDialog ws={ws} open={dlg === "debt"} onOpenChange={close} />
          <DebtPaymentDialog ws={ws} debt={debt} open={dlg === "pay-debt"} onOpenChange={close} />
        </>
      )}
      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm?.title ?? ""}
        description="Payments already recorded stay in your transactions. Debts take their own entries with them."
        confirmLabel="Remove"
        onConfirm={() => confirm?.run()}
      />
    </>
  );

  if (incomeMode)
    return (
      <div className="mx-auto grid w-full min-w-0 max-w-5xl grid-cols-[minmax(0,1fr)] gap-5">
        <MoneyHeader
          title="Income"
          sub="Salary and other money that comes in, and what has arrived"
          actions={
            <Button
              size="sm"
              onClick={() => {
                setBill(null);
                setNewType("income");
                setDlg("bill");
              }}
            >
              <Plus /> Add income
            </Button>
          }
        />
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          <Card className="gap-1 p-4">
            <dt className="text-muted-foreground text-xs">Received this month</dt>
            <dd>
              <Amount value={overview.data?.totals.income ?? 0} className="font-sans font-semibold text-lg" />
            </dd>
          </Card>
          <Card className="gap-1 p-4">
            <dt className="text-muted-foreground text-xs">Expected in 14 days</dt>
            <dd>
              {/* Kept per currency, never converted: "₱25,000.00 + US$2,000.00". */}
              <span className="font-semibold text-lg tabular-nums">{expectedText}</span>
            </dd>
          </Card>
          <Card className="col-span-2 gap-1 p-4 lg:col-span-1">
            <dt className="text-muted-foreground text-xs">Next payday</dt>
            <dd className="font-semibold text-lg">
              {nextPay ? `${shortDate(nextPay)}, ${comingText(nextPay, today).replace("expected ", "")}` : "None set"}
            </dd>
          </Card>
        </dl>
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          {billSection("income")}
          <Section
            title="Received recently"
            sub="Every income entry, scheduled or not."
            action={
              <Button variant="ghost" size="sm" asChild>
                <Link href="/money/transactions?type=income">See all</Link>
              </Button>
            }
          >
            {!received.data ? (
              <Skeleton className="m-4 h-16" />
            ) : recent.length === 0 ? (
              <Empty icon={HandCoins} text="Nothing received yet. Mark your salary received when it arrives." />
            ) : (
              <ul className="divide-y border-t">
                {recent.map((t) => (
                  <TxRow key={t.id} tx={t} today={today} compact onOpen={() => setEditTx(t)} />
                ))}
              </ul>
            )}
          </Section>
        </div>
        {dialogs}
        {ws && (
          <TxDialog
            ws={ws}
            shared={workspace?.kind === "shared"}
            tx={editTx}
            open={!!editTx}
            onOpenChange={(o) => !o && setEditTx(null)}
          />
        )}
      </div>
    );

  return (
    <div className="mx-auto grid w-full min-w-0 max-w-5xl grid-cols-[minmax(0,1fr)] gap-5">
      <MoneyHeader
        title="Bills and loans"
        sub="What is due, what you are paying off, and who owes whom"
        actions={
          <Button
            size="sm"
            onClick={() => {
              setBill(null);
              setNewType("expense");
              setDlg("bill");
            }}
          >
            <Plus /> Add bill
          </Button>
        }
      />
      {!hasAccounts && (
        <p className="rounded-md border border-dashed px-4 py-3 text-muted-foreground text-sm">
          Add an account on the{" "}
          <Link className="underline" href="/money">
            Overview
          </Link>{" "}
          first, so payments have somewhere to come from.
        </p>
      )}
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ["Due in 14 days", dueSoon.reduce((s, b) => s + b.amount, 0)],
          ["Loan balance", loanLeft],
          ["Owed to you", owedToYou],
          ["You owe people", youOwe],
        ].map(([label, v]) => (
          <Card key={label as string} className="gap-1 p-4">
            <dt className="text-muted-foreground text-xs">{label}</dt>
            <dd>
              <Amount value={v as number} className="font-sans font-semibold text-lg" />
            </dd>
          </Card>
        ))}
      </dl>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        {billSection("expense")}

        <div className="grid min-w-0 gap-4">
          <Section
            title="Loans"
            sub="Fixed payments"
            action={
              <Button variant="ghost" size="sm" onClick={() => setDlg("loan")}>
                <Plus /> Add
              </Button>
            }
          >
            {!loans.data ? (
              <Skeleton className="m-4 h-16" />
            ) : loans.data.length === 0 ? (
              <Empty icon={Landmark} text="No loans. Add one to see its payment schedule." />
            ) : (
              <ul className="divide-y border-t">
                {loans.data.map((l) => (
                  <li key={l.id} className="grid grid-cols-[minmax(0,1fr)] gap-2 px-4 py-3">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                      <Monogram
                        text={l.institution?.short ?? l.name.slice(0, 2).toUpperCase()}
                        logo={logoFor(l.institution?.id, l.name)}
                      />
                      <Link href={`/money/loans/${l.id}`} className="min-w-0 flex-1 hover:underline">
                        <span className="block truncate font-medium text-sm">{l.name}</span>
                        <span className="block text-muted-foreground text-xs">
                          {l.next
                            ? `Payment ${l.next.n} of ${l.schedule.length} ${dueText(l.next.due, today)} · ${pesos(l.next.payment)}`
                            : "Paid off"}
                        </span>
                      </Link>
                      {l.next ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="order-last ml-11 w-[calc(100%-2.75rem)] sm:order-none sm:ml-0 sm:w-auto"
                          disabled={!hasAccounts}
                          onClick={() => {
                            setLoan(l);
                            setDlg("pay-loan");
                          }}
                        >
                          Record payment
                        </Button>
                      ) : (
                        <span className="flex items-center gap-1 text-ok text-xs">
                          <Check className="size-3.5" /> Paid off
                        </span>
                      )}
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="size-7" aria-label={`More for ${l.name}`}>
                            <MoreHorizontal />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem asChild>
                            <Link href={`/money/loans/${l.id}`}>View schedule</Link>
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            variant="destructive"
                            onSelect={() => setConfirm({ title: `Remove ${l.name}?`, run: () => delLoan.mutate(l.id) })}
                          >
                            Remove
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                    <Bar pct={(l.principalRepaid / l.principal) * 100} />
                    <p className="text-muted-foreground text-xs">
                      {pesos(l.principalRepaid)} of {pesos(l.principal)} repaid · {pesos(l.remaining)} left
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section
            title="Debts"
            sub="Between you and other people. Never counted as income or spending."
            action={
              <Button variant="ghost" size="sm" onClick={() => setDlg("debt")}>
                <Plus /> Add
              </Button>
            }
          >
            {!debts.data ? (
              <Skeleton className="m-4 h-16" />
            ) : debts.data.length === 0 ? (
              <Empty
                icon={HandCoins}
                text="No debts. Record money you lent or borrowed, and part payments as they come."
              />
            ) : (
              <ul className="divide-y border-t">
                {debts.data.map((d) => (
                  <li key={d.id} className="grid grid-cols-[minmax(0,1fr)] gap-2 px-4 py-3">
                    <div className="flex items-center gap-3">
                      <Monogram text={d.person.slice(0, 2).toUpperCase()} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-sm">
                          {d.direction === "they_owe" ? `${d.person} owes you` : `You owe ${d.person}`}
                        </p>
                        <p className="truncate text-muted-foreground text-xs">
                          {[d.note, `since ${shortDate(d.startedOn)}`].filter(Boolean).join(" · ")}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        {d.settled ? (
                          <span className="flex items-center gap-1 text-ok text-xs">
                            <Check className="size-3.5" /> Settled
                          </span>
                        ) : (
                          <>
                            <Amount value={d.left} className="text-sm" />
                            <span className="block text-muted-foreground text-xs">left</span>
                          </>
                        )}
                      </div>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="size-7" aria-label={`More for ${d.person}`}>
                            <MoreHorizontal />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          {!d.settled && (
                            <DropdownMenuItem
                              onSelect={() => {
                                setDebt(d);
                                setDlg("pay-debt");
                              }}
                            >
                              {d.direction === "they_owe" ? "Record payment received" : "Record payment"}
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuItem
                            variant="destructive"
                            onSelect={() =>
                              setConfirm({
                                title: `Remove the debt with ${d.person}?`,
                                run: () => delDebt.mutate(d.id),
                              })
                            }
                          >
                            Remove
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                    <Bar pct={(d.paid / d.total) * 100} />
                    <div className="flex flex-wrap items-center justify-between gap-2 text-muted-foreground text-xs">
                      <span>
                        {pesos(d.paid)} of {pesos(d.total)} {d.direction === "they_owe" ? "received" : "paid"}
                      </span>
                      {!d.settled && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7"
                          onClick={() => {
                            setDebt(d);
                            setDlg("pay-debt");
                          }}
                        >
                          {d.direction === "they_owe" ? "Record payment received" : "Record payment"}
                        </Button>
                      )}
                    </div>
                    {d.payments.length > 0 && (
                      <details className="text-xs">
                        <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
                          {d.payments.length === 1 ? "1 payment" : `${d.payments.length} payments`}
                        </summary>
                        <ul className="mt-1.5 grid gap-1">
                          {d.payments.map((p) => (
                            <li key={p.id} className="flex items-center gap-2">
                              <span className="flex-1 text-muted-foreground">
                                {shortDate(p.paidOn)}
                                {p.account ? ` · ${d.direction === "they_owe" ? "into" : "from"} ${p.account}` : ""}
                              </span>
                              <Amount value={p.amount} />
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-6 px-1.5 text-muted-foreground"
                                onClick={() => delPayment.mutate({ id: d.id, paymentId: p.id })}
                              >
                                Remove
                              </Button>
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>
      </div>

      {dialogs}
    </div>
  );
}

function addDays(day: string, n: number) {
  if (!day) return day;
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
