"use client";
import { type BillInput, CURRENCIES, formatPesos, monthlyPayment, parsePesos } from "@gawi/validation";
import { type ReactNode, useEffect, useState } from "react";
import { DateField, MultiDateField } from "@/components/common/date-field";
import { ResponsiveDialog } from "@/components/common/responsive-dialog";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { repeatOptions } from "@/features/tasks/dates";
import { useToday } from "@/lib/use-today";
import { cn } from "@/lib/utils";
import {
  type Account,
  type Bill,
  type Debt,
  type Loan,
  useAccounts,
  useCategories,
  useCreateDebt,
  useCreateLoan,
  useDebtPayment,
  usePayBill,
  usePayLoan,
  useSaveBill,
} from "./api";
import { BillIcon } from "./biller";
import { Monogram } from "./display";
import { AccountSelect, Field, FormError, NONE, PesoInput, pesoText } from "./fields";

type DialogProps = { ws: string; open: boolean; onOpenChange: (o: boolean) => void };

/** Shared frame: footer with Cancel + primary, Enter submits. */
function Form({
  title,
  description,
  open,
  onOpenChange,
  submitLabel,
  pending,
  onSubmit,
  children,
}: {
  title: string;
  description?: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  submitLabel: string;
  pending?: boolean;
  onSubmit: () => void;
  children: ReactNode;
}) {
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={onSubmit} disabled={pending}>
            {submitLabel}
          </Button>
        </>
      }
    >
      <form
        className="grid gap-4 pb-1"
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
      >
        {children}
        <button type="submit" hidden />
      </form>
    </ResponsiveDialog>
  );
}

/* ---------- Bills ---------- */
const CUSTOM = "CUSTOM";
/** A loan or card account each payment comes off, so its balance goes down as you pay. */
function PayDownField({
  id,
  accounts,
  value,
  onChange,
}: {
  id: string;
  accounts: Account[];
  value: string;
  onChange: (v: string) => void;
}) {
  const owed = accounts.filter((a) => a.liability);
  if (!owed.length) return null;
  return (
    <Field id={id} label="Pays down">
      <AccountSelect id={id} accounts={owed} value={value} onChange={onChange} optional noneLabel="No account" />
      <p className="text-muted-foreground text-xs">
        {value
          ? "Each payment comes off this account's balance, so what you owe goes down."
          : "Link a loan or card account to take each payment off what you owe there."}
      </p>
    </Field>
  );
}

/** A repeat rule's last day ("UNTIL=20270315" -> "2027-03-15") and the rule without it. */
const untilOf = (rule: string) => {
  const m = rule.match(/(?:^|;)UNTIL=(\d{4})(\d{2})(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : "";
};
const baseRule = (rule: string) =>
  rule
    .split(";")
    .filter((p) => !p.startsWith("UNTIL="))
    .join(";");
type Ends = "never" | "date" | "count";

export function BillDialog({
  ws,
  bill,
  open,
  onOpenChange,
  payTo,
  type = "expense",
}: DialogProps & {
  bill?: Bill | null;
  payTo?: { id: string; name: string } | null;
  /** For a new entry: a bill, or income that arrives on a schedule (salary). An edit keeps the bill's own. */
  type?: "expense" | "income";
}) {
  const today = useToday();
  const accounts = useAccounts(ws).data ?? [];
  const income = (bill?.type ?? type) === "income";
  const cats = (useCategories(ws).data ?? []).filter((c) => c.kind === (income ? "income" : "expense"));
  const save = useSaveBill(ws);
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState("PHP");
  const [due, setDue] = useState("");
  const [rule, setRule] = useState("");
  const [dates, setDates] = useState<string[]>([]);
  const [accountId, setAccountId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [payToId, setPayToId] = useState("");
  const [ends, setEnds] = useState<Ends>("never");
  const [endDate, setEndDate] = useState("");
  const [count, setCount] = useState("");
  const [error, setError] = useState("");
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset when the dialog opens
  useEffect(() => {
    if (!open) return;
    setPayToId(bill?.payToAccountId ?? payTo?.id ?? "");
    setName(bill?.name ?? payTo?.name ?? "");
    setAmount(bill ? pesoText(bill.amount, bill.currency) : "");
    setCurrency(bill?.currency ?? "PHP");
    setDue(bill?.nextDue ?? today);
    setRule(baseRule(bill?.recurrence ?? ""));
    setEndDate(untilOf(bill?.recurrence ?? ""));
    setEnds(untilOf(bill?.recurrence ?? "") ? "date" : "never");
    setCount("");
    setDates(bill?.dueDates ?? []);
    setAccountId(bill?.accountId ?? "");
    setCategoryId(
      bill?.categoryId ?? cats.find((c) => c.name === (income ? "Salary" : "Bills and utilities"))?.id ?? "",
    );
    setError("");
  }, [open, bill]);
  const options = repeatOptions(due || today).filter((o) => o.value !== "none");
  const value = rule || options.find((o) => o.value.startsWith("FREQ=MONTHLY"))?.value || "";
  // Loans like Moca Moca fall on uneven days, so a bill can also run on dates picked one by one.
  const custom = value === CUSTOM;
  const submit = async () => {
    const cents = parsePesos(amount);
    if (!name.trim()) return setError(income ? "Name it, like Salary" : "Name the bill");
    if (!cents) return setError("Enter the usual amount like 2,500.00");
    if (custom && !dates.length) return setError(income ? "Tap at least one pay date" : "Tap at least one due date");
    if (!custom && !due) return setError(income ? "Pick the next pay date" : "Pick the next due date");
    const n = Number(count);
    if (!custom && ends === "count" && !(Number.isInteger(n) && n >= 1 && n <= 600))
      return setError(income ? "Enter how many times it's left, like 6" : "Enter how many payments are left, like 6");
    if (!custom && ends === "date" && (!endDate || endDate < due))
      return setError(
        income
          ? "Pick a last date on or after the next pay date"
          : "Pick a last payment date on or after the next due date",
      );
    await save.mutateAsync({
      id: bill?.id,
      type: income ? "income" : "expense",
      currency: (income ? currency : "PHP") as BillInput["currency"],
      name: name.trim(),
      amount: cents,
      nextDue: custom ? dates[0]! : due,
      recurrence: !custom && ends === "date" ? `${value};UNTIL=${endDate.replaceAll("-", "")}` : value,
      ...(!custom && ends === "count" ? { endsAfter: n } : {}),
      dueDates: custom ? dates : null,
      accountId: accountId || null,
      categoryId: categoryId || null,
      payToAccountId: income ? null : payToId || null,
    });
    onOpenChange(false);
  };
  return (
    <Form
      title={income ? (bill ? "Edit recurring income" : "Add recurring income") : bill ? "Edit bill" : "Add bill"}
      description={
        income
          ? "Use the usual amount. You confirm what actually arrived each time."
          : "Use the usual amount. You confirm the real one when you pay."
      }
      open={open}
      onOpenChange={onOpenChange}
      submitLabel="Save"
      pending={save.isPending}
      onSubmit={submit}
    >
      <Field id="bill-name" label="Name">
        {/* The logo or icon follows what you type, so you can see the bill was recognised. */}
        <div className="flex items-center gap-2">
          {income ? <Monogram cash className="size-9" /> : <BillIcon name={name} className="size-9" />}
          <Input
            id="bill-name"
            maxLength={60}
            placeholder={income ? "Salary, allowance, reimbursement" : "Meralco, PLDT, rent"}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError("");
            }}
          />
        </div>
      </Field>
      <div className={cn("grid gap-4", !custom && "sm:grid-cols-2")}>
        <Field id="bill-amount" label="Usual amount">
          {/* Income can be paid in another currency, like a US$ or S$ salary. */}
          <div className={cn(income && "grid grid-cols-[6.5rem_minmax(0,1fr)] gap-2")}>
            {income && (
              <Combobox
                id="bill-currency"
                aria-label="Currency"
                hintInField={false}
                value={currency}
                onChange={setCurrency}
                searchPlaceholder="Search currencies"
                groups={[
                  {
                    options: CURRENCIES.map((c) => ({
                      value: c.code,
                      label: c.code,
                      hint: c.name,
                      keywords: [c.name],
                    })),
                  },
                ]}
              />
            )}
            <PesoInput
              id="bill-amount"
              currency={income ? currency : "PHP"}
              value={amount}
              onChange={(v) => {
                setAmount(v);
                setError("");
              }}
            />
          </div>
        </Field>
        {!custom && (
          <Field id="bill-due" label={income ? "Next pay date" : "Next due"}>
            <DateField id="bill-due" value={due} onChange={(v) => v && setDue(v)} />
          </Field>
        )}
      </div>
      <Field id="bill-repeat" label="Repeats">
        <Select
          value={value}
          onValueChange={(v) => {
            setRule(v);
            // Start the picker from the date already chosen.
            if (v === CUSTOM && !dates.length && bill?.nextDue) setDates([bill.nextDue]);
            setError("");
          }}
        >
          <SelectTrigger id="bill-repeat" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {bill && bill.recurrence !== CUSTOM && !options.some((o) => o.value === baseRule(bill.recurrence)) && (
              <SelectItem value={baseRule(bill.recurrence)}>{bill.repeatText}</SelectItem>
            )}
            {options.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
            <SelectItem value={CUSTOM}>Custom dates</SelectItem>
          </SelectContent>
        </Select>
      </Field>
      {custom && (
        <Field id="bill-dates" label={income ? "Pay dates" : "Due dates"}>
          <MultiDateField
            id="bill-dates"
            value={dates}
            onChange={(v) => {
              setDates(v);
              setError("");
            }}
          />
        </Field>
      )}
      {!custom && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="bill-ends" label="Ends">
            <Select
              value={ends}
              onValueChange={(v) => {
                setEnds(v as Ends);
                setError("");
              }}
            >
              <SelectTrigger id="bill-ends" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="never">Never</SelectItem>
                <SelectItem value="count">
                  {income ? "After a number of times" : "After a number of payments"}
                </SelectItem>
                <SelectItem value="date">On a date</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          {ends === "count" && (
            <Field id="bill-count" label={income ? "Times left" : "Payments left"}>
              <Input
                id="bill-count"
                inputMode="numeric"
                placeholder="6"
                value={count}
                onChange={(e) => setCount(e.target.value.replace(/\D/g, "").slice(0, 3))}
              />
              <p className="text-muted-foreground text-xs">
                {income ? "Counting the next pay date." : "Counting the next due date."}
              </p>
            </Field>
          )}
          {ends === "date" && (
            <Field id="bill-end" label={income ? "Last date" : "Last payment"}>
              <DateField id="bill-end" value={endDate} onChange={(v) => setEndDate(v ?? "")} />
            </Field>
          )}
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="bill-account" label={income ? "Usually goes to" : "Usually paid from"}>
          <AccountSelect
            id="bill-account"
            accounts={income ? accounts.filter((a) => !a.liability) : accounts.filter((a) => a.id !== payToId)}
            value={accountId}
            onChange={setAccountId}
            optional
            noneLabel="Ask each time"
          />
        </Field>
        <Field id="bill-cat" label="Category">
          <Combobox
            id="bill-cat"
            value={categoryId || NONE}
            onChange={(v) => setCategoryId(v === NONE ? "" : v)}
            searchPlaceholder="Search categories"
            groups={[
              { options: [{ value: NONE, label: "Uncategorised" }] },
              { options: cats.map((c) => ({ value: c.id, label: c.name })) },
            ]}
          />
        </Field>
      </div>
      {!income && <PayDownField id="bill-payto" accounts={accounts} value={payToId} onChange={setPayToId} />}
      <FormError error={error} />
    </Form>
  );
}

export function PayBillDialog({ ws, bill, open, onOpenChange }: DialogProps & { bill: Bill | null }) {
  const today = useToday();
  const accounts = useAccounts(ws).data ?? [];
  const pay = usePayBill(ws);
  const [amount, setAmount] = useState("");
  const [accountId, setAccountId] = useState("");
  const [on, setOn] = useState("");
  const [error, setError] = useState("");
  // The usual amount, when it can go straight in: bills are pesos; income only into an account of its currency.
  const usualFor = (id: string) => {
    if (!bill) return "";
    if (bill.type !== "income") return pesoText(bill.amount);
    const cur = accounts.find((a) => a.id === id)?.currency ?? "PHP";
    return cur === bill.currency ? pesoText(bill.amount, cur) : "";
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset when the dialog opens
  useEffect(() => {
    if (!open || !bill) return;
    const id = bill.accountId ?? accounts.find((a) => !a.liability)?.id ?? "";
    setAccountId(id);
    setAmount(usualFor(id));
    setOn(today);
    setError("");
  }, [open, bill]);
  if (!bill) return null;
  const income = bill.type === "income";
  const accountCur = accounts.find((a) => a.id === accountId)?.currency ?? "PHP";
  const submit = async () => {
    const cents = parsePesos(amount);
    if (!cents) return setError(income ? "Enter what arrived" : "Enter what you paid");
    if (!accountId) return setError(income ? "Pick the account it went to" : "Pick the account you paid from");
    await pay.mutateAsync({ id: bill.id, amount: cents, accountId, paidOn: on || undefined, income });
    onOpenChange(false);
  };
  return (
    <Form
      title={income ? `Received ${bill.name}` : `Pay ${bill.name}`}
      description={
        income
          ? `Usually ${formatPesos(bill.amount, { currency: bill.currency })}. Enter what landed, in the account's currency.`
          : `Usually ${formatPesos(bill.amount)}. Enter what you actually paid.`
      }
      open={open}
      onOpenChange={onOpenChange}
      submitLabel={income ? "Mark received" : "Mark paid"}
      pending={pay.isPending}
      onSubmit={submit}
    >
      <Field id="pay-amount" label={income ? `Amount received (${accountCur})` : "Amount paid"}>
        <PesoInput
          id="pay-amount"
          currency={income ? accountCur : "PHP"}
          autoFocus
          value={amount}
          onChange={(v) => {
            setAmount(v);
            setError("");
          }}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="pay-account" label={income ? "Went to" : "Paid from"}>
          <AccountSelect
            id="pay-account"
            accounts={
              income ? accounts.filter((a) => !a.liability) : accounts.filter((a) => a.id !== bill.payToAccountId)
            }
            value={accountId}
            onChange={(id) => {
              // Switching between a US$ and a peso account: the old figure no longer means the same.
              if (income && amount === usualFor(accountId)) setAmount(usualFor(id));
              setAccountId(id);
            }}
          />
        </Field>
        <Field id="pay-date" label={income ? "Received on" : "Paid on"}>
          <DateField id="pay-date" max={today} value={on} onChange={(v) => v && setOn(v)} />
        </Field>
      </div>
      <FormError error={error} />
    </Form>
  );
}

/* ---------- Loans ---------- */
export function LoanDialog({ ws, open, onOpenChange }: DialogProps) {
  const today = useToday();
  const accounts = useAccounts(ws).data ?? [];
  const create = useCreateLoan(ws);
  const [name, setName] = useState("");
  const [principal, setPrincipal] = useState("");
  const [rate, setRate] = useState("");
  const [months, setMonths] = useState("");
  const [first, setFirst] = useState("");
  const [accountId, setAccountId] = useState("");
  const [payToId, setPayToId] = useState("");
  const [error, setError] = useState("");
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset when the dialog opens
  useEffect(() => {
    if (!open) return;
    setName("");
    setPrincipal("");
    setRate("");
    setMonths("");
    setFirst(today);
    setAccountId("");
    setPayToId("");
    setError("");
  }, [open]);
  const cents = parsePesos(principal);
  const bp = /^\d{1,3}(\.\d{1,2})?$/.test(rate.trim()) ? Math.round(Number(rate) * 100) : null;
  const n = /^\d{1,3}$/.test(months.trim()) ? Number(months) : null;
  const preview = cents && bp !== null && bp <= 10000 && n && n >= 1 && n <= 480 ? monthlyPayment(cents, bp, n) : null;
  const submit = async () => {
    if (!name.trim()) return setError("Name the loan");
    if (!cents) return setError("Enter the amount borrowed");
    if (bp === null || bp > 10000) return setError("Enter the yearly interest rate, like 10.5");
    if (!n || n > 480) return setError("Enter the number of monthly payments (1 to 480)");
    if (!first) return setError("Pick the first payment date");
    await create.mutateAsync({
      name: name.trim(),
      principal: cents,
      annualRateBp: bp,
      termMonths: n,
      firstDue: first,
      accountId: accountId || null,
      payToAccountId: payToId || null,
    });
    onOpenChange(false);
  };
  return (
    <Form
      title="Add loan"
      description="A fixed payment every month. Gawi works out the schedule."
      open={open}
      onOpenChange={onOpenChange}
      submitLabel="Add loan"
      pending={create.isPending}
      onSubmit={submit}
    >
      <Field id="loan-name" label="Name">
        <Input
          id="loan-name"
          maxLength={60}
          placeholder="Pag-IBIG salary loan"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setError("");
          }}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field id="loan-principal" label="Amount borrowed">
          <PesoInput
            id="loan-principal"
            value={principal}
            onChange={(v) => {
              setPrincipal(v);
              setError("");
            }}
          />
        </Field>
        <Field id="loan-rate" label="Interest a year (%)">
          <Input
            id="loan-rate"
            inputMode="decimal"
            placeholder="10.5"
            className="tabular-nums"
            value={rate}
            onChange={(e) => {
              setRate(e.target.value);
              setError("");
            }}
          />
        </Field>
        <Field id="loan-months" label="Months">
          <Input
            id="loan-months"
            inputMode="numeric"
            placeholder="24"
            className="tabular-nums"
            value={months}
            onChange={(e) => {
              setMonths(e.target.value);
              setError("");
            }}
          />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="loan-first" label="First payment due">
          <DateField id="loan-first" value={first} onChange={(v) => v && setFirst(v)} />
        </Field>
        <Field id="loan-account" label="Usually paid from">
          <AccountSelect
            id="loan-account"
            accounts={accounts.filter((a) => a.id !== payToId)}
            value={accountId}
            onChange={setAccountId}
            optional
            noneLabel="Ask each time"
          />
        </Field>
      </div>
      <PayDownField id="loan-payto" accounts={accounts} value={payToId} onChange={setPayToId} />
      <p className="rounded-md bg-muted px-3 py-2 text-sm" aria-live="polite">
        {preview ? (
          <>
            Monthly payment <span className="font-medium tabular-nums">{formatPesos(preview)}</span>
          </>
        ) : (
          <span className="text-muted-foreground">Fill in the amount, rate and months to see the monthly payment.</span>
        )}
      </p>
      <FormError error={error} />
    </Form>
  );
}

export function PayLoanDialog({ ws, loan, open, onOpenChange }: DialogProps & { loan: Loan | null }) {
  const today = useToday();
  const accounts = useAccounts(ws).data ?? [];
  const pay = usePayLoan(ws);
  const [accountId, setAccountId] = useState("");
  const [on, setOn] = useState("");
  const [error, setError] = useState("");
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset when the dialog opens
  useEffect(() => {
    if (!open || !loan) return;
    setAccountId(loan.accountId ?? accounts.find((a) => !a.liability)?.id ?? "");
    setOn(today);
    setError("");
  }, [open, loan]);
  if (!loan?.next) return null;
  const submit = async () => {
    if (!accountId) return setError("Pick the account you paid from");
    await pay.mutateAsync({ id: loan.id, accountId, paidOn: on || undefined });
    onOpenChange(false);
  };
  return (
    <Form
      title={`Payment ${loan.next.n} of ${loan.schedule.length}`}
      description={`${loan.name}: ${formatPesos(loan.next.payment)}, recorded as one expense.`}
      open={open}
      onOpenChange={onOpenChange}
      submitLabel="Record payment"
      pending={pay.isPending}
      onSubmit={submit}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="lpay-account" label="Paid from">
          <AccountSelect
            id="lpay-account"
            accounts={accounts.filter((a) => a.id !== loan.payToAccountId)}
            value={accountId}
            onChange={setAccountId}
          />
        </Field>
        <Field id="lpay-date" label="Paid on">
          <DateField id="lpay-date" max={today} value={on} onChange={(v) => v && setOn(v)} />
        </Field>
      </div>
      <p className="text-muted-foreground text-xs">
        Principal {formatPesos(loan.next.principal)} · interest {formatPesos(loan.next.interest)}
      </p>
      <FormError error={error} />
    </Form>
  );
}

/* ---------- Debts ---------- */
export function DebtDialog({ ws, open, onOpenChange }: DialogProps) {
  const today = useToday();
  const accounts = useAccounts(ws).data ?? [];
  const create = useCreateDebt(ws);
  const [direction, setDirection] = useState<"they_owe" | "i_owe">("they_owe");
  const [person, setPerson] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [on, setOn] = useState("");
  const [accountId, setAccountId] = useState("");
  const [error, setError] = useState("");
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset when the dialog opens
  useEffect(() => {
    if (!open) return;
    setDirection("they_owe");
    setPerson("");
    setAmount("");
    setNote("");
    setOn(today);
    setAccountId("");
    setError("");
  }, [open]);
  const submit = async () => {
    const cents = parsePesos(amount);
    if (!person.trim()) return setError("Who is it with?");
    if (!cents) return setError("Enter the amount");
    await create.mutateAsync({
      person: person.trim(),
      direction,
      total: cents,
      note: note.trim() || null,
      startedOn: on || undefined,
      accountId: accountId || null,
    });
    onOpenChange(false);
  };
  return (
    <Form
      title="Add debt"
      description="Money between you and another person. It is never counted as income or spending."
      open={open}
      onOpenChange={onOpenChange}
      submitLabel="Add"
      pending={create.isPending}
      onSubmit={submit}
    >
      <ToggleGroup
        type="single"
        variant="outline"
        value={direction}
        onValueChange={(v) => v && setDirection(v as typeof direction)}
        className="grid w-full grid-cols-2"
        aria-label="Direction"
      >
        <ToggleGroupItem value="they_owe">They owe me</ToggleGroupItem>
        <ToggleGroupItem value="i_owe">I owe them</ToggleGroupItem>
      </ToggleGroup>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="debt-person" label="Person">
          <Input
            id="debt-person"
            maxLength={60}
            placeholder="Name"
            value={person}
            onChange={(e) => {
              setPerson(e.target.value);
              setError("");
            }}
          />
        </Field>
        <Field id="debt-amount" label="Amount">
          <PesoInput
            id="debt-amount"
            value={amount}
            onChange={(v) => {
              setAmount(v);
              setError("");
            }}
          />
        </Field>
      </div>
      <Field id="debt-note" label="What for">
        <Input
          id="debt-note"
          maxLength={200}
          placeholder="Optional"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="debt-date" label="Since">
          <DateField id="debt-date" max={today} value={on} onChange={(v) => v && setOn(v)} />
        </Field>
        <Field id="debt-account" label={direction === "they_owe" ? "Lent from" : "Received into"}>
          <AccountSelect
            id="debt-account"
            accounts={accounts}
            value={accountId}
            onChange={setAccountId}
            optional
            noneLabel="Not through an account"
          />
        </Field>
      </div>
      <FormError error={error} />
    </Form>
  );
}

export function DebtPaymentDialog({ ws, debt, open, onOpenChange }: DialogProps & { debt: Debt | null }) {
  const today = useToday();
  const accounts = useAccounts(ws).data ?? [];
  const pay = useDebtPayment(ws);
  const [amount, setAmount] = useState("");
  const [on, setOn] = useState("");
  const [accountId, setAccountId] = useState("");
  const [error, setError] = useState("");
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset when the dialog opens
  useEffect(() => {
    if (!open || !debt) return;
    setAmount(pesoText(debt.left));
    setOn(today);
    setAccountId("");
    setError("");
  }, [open, debt]);
  if (!debt) return null;
  const theyPay = debt.direction === "they_owe";
  const submit = async () => {
    const cents = parsePesos(amount);
    if (!cents) return setError("Enter the amount");
    if (cents > debt.left) return setError(`Only ${formatPesos(debt.left)} is left`);
    await pay.mutateAsync({ id: debt.id, amount: cents, paidOn: on || undefined, accountId: accountId || null });
    onOpenChange(false);
  };
  return (
    <Form
      title={theyPay ? `Payment from ${debt.person}` : `Payment to ${debt.person}`}
      description={`${formatPesos(debt.left)} left. Part payments are fine.`}
      open={open}
      onOpenChange={onOpenChange}
      submitLabel="Record payment"
      pending={pay.isPending}
      onSubmit={submit}
    >
      <Field id="dpay-amount" label="Amount">
        <PesoInput
          id="dpay-amount"
          autoFocus
          value={amount}
          onChange={(v) => {
            setAmount(v);
            setError("");
          }}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="dpay-date" label="On">
          <DateField id="dpay-date" max={today} value={on} onChange={(v) => v && setOn(v)} />
        </Field>
        <Field id="dpay-account" label={theyPay ? "Received into" : "Paid from"}>
          <AccountSelect
            id="dpay-account"
            accounts={accounts}
            value={accountId}
            onChange={setAccountId}
            optional
            noneLabel="Not through an account"
          />
        </Field>
      </div>
      <FormError error={error} />
    </Form>
  );
}
