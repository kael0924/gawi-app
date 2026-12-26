"use client";
import { currencySymbol, formatPesos, parsePesos } from "@gawi/validation";
import { Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { DateField } from "@/components/common/date-field";
import { ResponsiveDialog } from "@/components/common/responsive-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useMembers } from "@/features/tasks/api";
import { useToday } from "@/lib/use-today";
import { AccountDialog } from "./account-dialog";
import { type Tx, useAccounts, useCategories, useCreateAccount, useCreateTx, useDeleteTx, useUpdateTx } from "./api";
import { ACCOUNT_GROUPS, logoFor, Monogram } from "./display";

type Kind = "expense" | "income" | "transfer";
const NONE = "__none";
/** Cash is always offered; picking it before you have a Cash account makes one (starting at ₱0) when you save. */
const CASH = "__cash";
const NEW = "__new";

export function TxDialog({
  ws,
  shared,
  tx,
  defaults,
  open,
  onOpenChange,
}: {
  ws: string;
  shared: boolean;
  tx?: Tx | null;
  /** Prefill for a new transaction (Quick log drafts). amount is in the account's smallest unit. */
  defaults?: {
    accountId?: string;
    type?: Kind;
    amount?: number;
    payee?: string;
    categoryId?: string | null;
    date?: string;
  };
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const today = useToday();
  const accounts = (useAccounts(ws).data ?? []).filter(
    (a) => !a.archived || a.id === tx?.account.id || a.id === tx?.toAccount?.id,
  );
  const categories = useCategories(ws).data ?? [];
  const members = useMembers(shared ? ws : undefined).data ?? [];
  const create = useCreateTx(ws);
  const update = useUpdateTx(ws);
  const del = useDeleteTx(ws);
  const addAccount = useCreateAccount(ws);
  const hasCash = accounts.some((a) => a.kind === "cash" && !a.archived);

  const [type, setType] = useState<Kind>("expense");
  const [amount, setAmount] = useState("");
  const [accountId, setAccountId] = useState("");
  const [toAccountId, setToAccountId] = useState("");
  const [toAmount, setToAmount] = useState("");
  const [categoryId, setCategoryId] = useState(NONE);
  const [date, setDate] = useState("");
  const [payee, setPayee] = useState("");
  const [note, setNote] = useState("");
  const [paidBy, setPaidBy] = useState("");
  const [error, setError] = useState("");
  const [adding, setAdding] = useState<"from" | "to" | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset only when the dialog opens
  useEffect(() => {
    if (!open) return;
    setType(tx?.type ?? defaults?.type ?? "expense");
    const startAcct = defaults?.accountId ? accounts.find((a) => a.id === defaults.accountId) : undefined;
    setAmount(
      tx
        ? formatPesos(tx.amount, { currency: tx.currency }).replace(/^[^\d]+/, "")
        : defaults?.amount
          ? formatPesos(defaults.amount, { currency: startAcct?.currency ?? "PHP" }).replace(/^[^\d]+/, "")
          : "",
    );
    setToAmount(tx?.toAmount ? formatPesos(tx.toAmount).replace(/^[^\d]+/, "") : "");
    setAccountId(
      tx?.account.id ?? defaults?.accountId ?? accounts.find((a) => !a.liability && !a.archived)?.id ?? CASH,
    );
    setToAccountId(tx?.toAccount?.id ?? "");
    setCategoryId(tx?.category?.id ?? defaults?.categoryId ?? NONE);
    setDate(tx?.occurredOn ?? defaults?.date ?? today);
    setPayee(tx?.payee ?? defaults?.payee ?? "");
    setNote(tx?.note ?? "");
    setPaidBy(tx?.paidBy?.id ?? "");
    setError("");
  }, [open, tx]);

  const cats = categories.filter((c) => c.kind === type);
  // Amounts are in the account's currency; Cash made here is in pesos.
  const curOf = (id: string) => (id === CASH ? "PHP" : (accounts.find((a) => a.id === id)?.currency ?? "PHP"));
  const cur = curOf(accountId);
  const toCur = curOf(toAccountId);
  const crosses = type === "transfer" && !!toAccountId && cur !== toCur;
  const pending = create.isPending || update.isPending || addAccount.isPending;

  const submit = async () => {
    const cents = parsePesos(amount);
    if (!cents) return setError("Enter an amount like 250.00");
    if (!accountId) return setError("Add an account first");
    if (type === "transfer" && (!toAccountId || toAccountId === accountId))
      return setError("Pick two different accounts");
    if (date > today && !tx) return setError("That date hasn't happened yet");
    let cashId: string | undefined;
    if (accountId === CASH || (type === "transfer" && toAccountId === CASH)) {
      try {
        cashId = (await addAccount.mutateAsync({ name: "Cash", kind: "cash", openingBalance: 0 })).id;
      } catch {
        return;
      }
    }
    const pick = (id: string) => (id === CASH ? cashId! : id);
    const received = crosses && toAmount.trim() ? parsePesos(toAmount) : null;
    if (crosses && toAmount.trim() && !received) return setError("Enter the amount that arrived like 1,250.00");
    const json = {
      type,
      amount: cents,
      accountId: pick(accountId),
      toAccountId: type === "transfer" ? pick(toAccountId) : null,
      // Left empty, the server works it out at today's rate.
      toAmount: crosses ? received : null,
      categoryId: type === "transfer" || categoryId === NONE ? null : categoryId,
      occurredOn: date || today,
      payee: payee.trim() || null,
      note: note.trim() || null,
      ...(shared && paidBy ? { paidBy } : {}),
    };
    if (tx) await update.mutateAsync({ id: tx.id, ...json });
    else await create.mutateAsync(json);
    onOpenChange(false);
  };

  // Grouped like the Accounts list, with logos, plus Cash and "Add an account" so the list is never a dead end.
  const accountSelect = (id: string, value: string, set: (v: string) => void, exclude?: string) => (
    <Select
      value={value}
      onValueChange={(v) => {
        setError("");
        if (v === NEW) return setAdding(id === "tx-to" ? "to" : "from");
        set(v);
      }}
    >
      <SelectTrigger id={id} className="w-full">
        <SelectValue placeholder="Pick an account" />
      </SelectTrigger>
      <SelectContent>
        {ACCOUNT_GROUPS.map((g) => {
          const list = accounts.filter(
            (a) =>
              (g.kinds as readonly string[]).includes(a.kind) && a.id !== exclude && (!a.archived || a.id === value),
          );
          const cash = g.kinds[0] === "cash" && !hasCash && exclude !== CASH;
          if (!list.length && !cash) return null;
          return (
            <SelectGroup key={g.label}>
              <SelectLabel>{g.label}</SelectLabel>
              {cash && (
                <SelectItem value={CASH}>
                  <Monogram text="₱" className="size-5 text-[9px]" />
                  Cash
                </SelectItem>
              )}
              {list.map((a) => (
                <SelectItem key={a.id} value={a.id}>
                  <Monogram
                    text={a.institution?.short ?? a.name.slice(0, 2).toUpperCase()}
                    logo={logoFor(a.institution?.id, a.name)}
                    className="size-5 text-[8.5px]"
                  />
                  {a.name}
                  {a.liability ? " (you owe)" : ""}
                </SelectItem>
              ))}
            </SelectGroup>
          );
        })}
        <SelectSeparator />
        <SelectItem value={NEW}>
          <Plus className="size-4" />
          Add an account
        </SelectItem>
      </SelectContent>
    </Select>
  );

  return (
    <>
      <ResponsiveDialog
        open={open}
        onOpenChange={onOpenChange}
        guard
        title={tx ? "Edit transaction" : "Add transaction"}
        description={
          type === "transfer" ? "Moving money between your accounts is never counted as spending." : undefined
        }
        footer={
          <>
            {tx && (
              <Button
                variant="ghost"
                className="text-destructive hover:text-destructive sm:mr-auto"
                onClick={() => {
                  del.mutate(tx.id);
                  onOpenChange(false);
                }}
              >
                Delete
              </Button>
            )}
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button onClick={submit} disabled={pending}>
              {tx ? "Save" : "Add"}
            </Button>
          </>
        }
      >
        <form
          className="grid gap-4 pb-1"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <ToggleGroup
            type="single"
            variant="outline"
            value={type}
            onValueChange={(v) => {
              if (!v) return;
              setType(v as Kind);
              setCategoryId(NONE);
              setError("");
            }}
            className="grid w-full grid-cols-3"
            aria-label="Transaction type"
          >
            <ToggleGroupItem value="expense">Expense</ToggleGroupItem>
            <ToggleGroupItem value="income">Income</ToggleGroupItem>
            <ToggleGroupItem value="transfer">Transfer</ToggleGroupItem>
          </ToggleGroup>

          <div className="grid gap-2">
            <Label htmlFor="tx-amount">Amount</Label>
            <div className="relative">
              <span className="-translate-y-1/2 pointer-events-none absolute top-1/2 left-3 text-muted-foreground">
                {currencySymbol(cur).trim()}
              </span>
              <Input
                id="tx-amount"
                autoFocus
                inputMode="decimal"
                placeholder="0.00"
                style={{ paddingLeft: `${1.15 + currencySymbol(cur).trim().length * 0.6}rem` }}
                className="h-11 text-lg tabular-nums"
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  setError("");
                }}
              />
            </div>
          </div>

          {type === "transfer" ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="tx-from">From</Label>
                {accountSelect("tx-from", accountId, setAccountId)}
              </div>
              <div className="grid gap-2">
                <Label htmlFor="tx-to">To</Label>
                {accountSelect("tx-to", toAccountId, setToAccountId, accountId)}
              </div>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="tx-account">{type === "income" ? "Into" : "Paid from"}</Label>
                {accountSelect("tx-account", accountId, setAccountId)}
              </div>
              <div className="grid gap-2">
                <Label htmlFor="tx-cat">Category</Label>
                <Select value={categoryId} onValueChange={setCategoryId}>
                  <SelectTrigger id="tx-cat" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>Uncategorised</SelectItem>
                    {cats.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}

          {crosses && (
            <div className="grid gap-2">
              <Label htmlFor="tx-to-amount">Amount that arrived in {toCur}</Label>
              <div className="relative">
                <span className="-translate-y-1/2 pointer-events-none absolute top-1/2 left-3 text-muted-foreground text-sm">
                  {currencySymbol(toCur).trim()}
                </span>
                <Input
                  id="tx-to-amount"
                  inputMode="decimal"
                  placeholder="Leave empty to use today's rate"
                  style={{ paddingLeft: `${1.1 + currencySymbol(toCur).trim().length * 0.55}rem` }}
                  className="tabular-nums"
                  value={toAmount}
                  onChange={(e) => {
                    setToAmount(e.target.value);
                    setError("");
                  }}
                />
              </div>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="tx-date">Date</Label>
              <DateField id="tx-date" max={tx ? undefined : today} value={date} onChange={(v) => v && setDate(v)} />
            </div>
            {type !== "transfer" && (
              <div className="grid gap-2">
                <Label htmlFor="tx-payee">{type === "income" ? "From" : "Where"}</Label>
                <Input
                  id="tx-payee"
                  maxLength={80}
                  placeholder={type === "income" ? "Employer or client" : "Store, person or service"}
                  value={payee}
                  onChange={(e) => setPayee(e.target.value)}
                />
              </div>
            )}
          </div>

          {shared && type === "expense" && members.length > 1 && (
            <div className="grid gap-2">
              <Label htmlFor="tx-paidby">Paid by</Label>
              <Select value={paidBy || NONE} onValueChange={(v) => setPaidBy(v === NONE ? "" : v)}>
                <SelectTrigger id="tx-paidby" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Me</SelectItem>
                  {members.map((mb) => (
                    <SelectItem key={mb.id} value={mb.id}>
                      {mb.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-muted-foreground text-xs">Shared spending is split evenly in the overview.</p>
            </div>
          )}

          <div className="grid gap-2">
            <Label htmlFor="tx-note">Note</Label>
            <Input
              id="tx-note"
              maxLength={500}
              placeholder="Optional"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>

          {error && (
            <p role="alert" className="text-destructive text-sm">
              {error}
            </p>
          )}
          <button type="submit" hidden />
        </form>
      </ResponsiveDialog>
      <AccountDialog
        ws={ws}
        shared={shared}
        open={!!adding}
        onOpenChange={(o) => !o && setAdding(null)}
        onCreated={(a) => {
          if (adding === "to") setToAccountId(a.id);
          else setAccountId(a.id);
          setAdding(null);
        }}
      />
    </>
  );
}
