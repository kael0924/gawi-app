"use client";
import { formatPesos, parsePesos } from "@gawi/validation";
import { useEffect, useState } from "react";
import { ResponsiveDialog } from "@/components/common/responsive-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useMembers } from "@/features/tasks/api";
import { useToday } from "@/lib/use-today";
import { type Tx, useAccounts, useCategories, useCreateTx, useDeleteTx, useUpdateTx } from "./api";

type Kind = "expense" | "income" | "transfer";
const NONE = "__none";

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
  defaults?: { accountId?: string; type?: Kind };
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

  const [type, setType] = useState<Kind>("expense");
  const [amount, setAmount] = useState("");
  const [accountId, setAccountId] = useState("");
  const [toAccountId, setToAccountId] = useState("");
  const [categoryId, setCategoryId] = useState(NONE);
  const [date, setDate] = useState("");
  const [payee, setPayee] = useState("");
  const [note, setNote] = useState("");
  const [paidBy, setPaidBy] = useState("");
  const [error, setError] = useState("");

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset only when the dialog opens
  useEffect(() => {
    if (!open) return;
    setType(tx?.type ?? defaults?.type ?? "expense");
    setAmount(tx ? formatPesos(tx.amount).replace("₱", "") : "");
    setAccountId(
      tx?.account.id ?? defaults?.accountId ?? accounts.find((a) => !a.liability)?.id ?? accounts[0]?.id ?? "",
    );
    setToAccountId(tx?.toAccount?.id ?? "");
    setCategoryId(tx?.category?.id ?? NONE);
    setDate(tx?.occurredOn ?? today);
    setPayee(tx?.payee ?? "");
    setNote(tx?.note ?? "");
    setPaidBy(tx?.paidBy?.id ?? "");
    setError("");
  }, [open, tx]);

  const cats = categories.filter((c) => c.kind === type);
  const pending = create.isPending || update.isPending;

  const submit = async () => {
    const cents = parsePesos(amount);
    if (!cents) return setError("Enter an amount like 250.00");
    if (!accountId) return setError("Add an account first");
    if (type === "transfer" && (!toAccountId || toAccountId === accountId))
      return setError("Pick two different accounts");
    if (date > today && !tx) return setError("That date hasn't happened yet");
    const json = {
      type,
      amount: cents,
      accountId,
      toAccountId: type === "transfer" ? toAccountId : null,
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

  const accountSelect = (id: string, value: string, set: (v: string) => void, exclude?: string) => (
    <Select
      value={value}
      onValueChange={(v) => {
        set(v);
        setError("");
      }}
    >
      <SelectTrigger id={id} className="w-full">
        <SelectValue placeholder="Pick an account" />
      </SelectTrigger>
      <SelectContent>
        {accounts
          .filter((a) => a.id !== exclude)
          .map((a) => (
            <SelectItem key={a.id} value={a.id}>
              {a.name}
              {a.liability ? " (you owe)" : ""}
            </SelectItem>
          ))}
      </SelectContent>
    </Select>
  );

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={tx ? "Edit transaction" : "Add transaction"}
      description={type === "transfer" ? "Moving money between your accounts is never counted as spending." : undefined}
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
          <Button onClick={submit} disabled={pending || accounts.length === 0}>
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
              ₱
            </span>
            <Input
              id="tx-amount"
              autoFocus
              inputMode="decimal"
              placeholder="0.00"
              className="h-11 pl-7 font-mono text-lg tabular-nums"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                setError("");
              }}
            />
          </div>
        </div>

        {accounts.length === 0 ? (
          <p className="rounded-md border border-dashed p-3 text-muted-foreground text-sm">
            Add an account first, such as Cash or GCash.
          </p>
        ) : type === "transfer" ? (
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

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="tx-date">Date</Label>
            <Input
              id="tx-date"
              type="date"
              max={tx ? undefined : today}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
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
  );
}
