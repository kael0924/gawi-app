"use client";
import { formatPesos, parsePesos } from "@gawi/validation";
import { Check, MoreHorizontal, PiggyBank, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { DateField } from "@/components/common/date-field";
import { Empty } from "@/components/common/empty";
import { ResponsiveDialog } from "@/components/common/responsive-dialog";
import { ProgressRows } from "@/components/common/skeletons";
import { useWorkspace } from "@/components/shell/workspace-context";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { longDate } from "@/lib/format";
import { useToday } from "@/lib/use-today";
import { type SavingsGoal, useAccounts, useContribute, useDeleteSavings, useSaveSavings, useSavings } from "./api";
import { Amount, Bar, pesos } from "./display";
import { AccountSelect, Field, FormError, PesoInput, pesoText } from "./fields";
import { MoneyHeader } from "./money-nav";

export function SavingsView() {
  const { workspace } = useWorkspace();
  const ws = workspace?.id ?? "";
  const goals = useSavings(ws || undefined);
  const del = useDeleteSavings(ws);
  const [edit, setEdit] = useState<SavingsGoal | null>(null);
  const [open, setOpen] = useState(false);
  const [contrib, setContrib] = useState<SavingsGoal | null>(null);
  const [confirm, setConfirm] = useState<SavingsGoal | null>(null);
  const newGoal = () => {
    setEdit(null);
    setOpen(true);
  };
  return (
    <div className="mx-auto grid w-full min-w-0 max-w-5xl grid-cols-[minmax(0,1fr)] gap-5">
      <MoneyHeader
        title="Savings goals"
        sub="Money set aside on purpose"
        actions={
          <Button size="sm" onClick={newGoal}>
            <Plus /> New goal
          </Button>
        }
      />
      {!goals.data ? (
        <ProgressRows n={2} />
      ) : goals.data.length === 0 ? (
        <Empty
          icon={PiggyBank}
          title="No savings goals yet"
          action={
            <Button size="sm" onClick={newGoal}>
              <Plus /> New goal
            </Button>
          }
        >
          Name what you are saving for, such as an emergency fund. Link a savings account and progress follows its
          balance.
        </Empty>
      ) : (
        <div className="grid gap-3">
          {goals.data.map((g) => (
            <Card key={g.id} className="gap-3 p-4">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{g.name}</p>
                  <p className="text-muted-foreground text-xs">
                    {g.account ? `Follows ${g.account.name}` : "Added by hand"}
                    {g.targetDate ? ` · by ${longDate(g.targetDate)}` : ""}
                  </p>
                </div>
                {!g.account && !g.reached && (
                  <Button size="sm" variant="outline" onClick={() => setContrib(g)}>
                    Add money
                  </Button>
                )}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" className="size-7" aria-label={`More for ${g.name}`}>
                      <MoreHorizontal />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem
                      onSelect={() => {
                        setEdit(g);
                        setOpen(true);
                      }}
                    >
                      Edit
                    </DropdownMenuItem>
                    {!g.account && (
                      <DropdownMenuItem onSelect={() => setContrib(g)}>Add or take out money</DropdownMenuItem>
                    )}
                    <DropdownMenuItem variant="destructive" onSelect={() => setConfirm(g)}>
                      Remove
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
              <div className="flex items-baseline gap-1.5">
                <Amount value={g.saved} className="font-sans font-semibold text-2xl tracking-tight" />
                <span className="text-muted-foreground text-sm">of {pesos(g.target)}</span>
              </div>
              <Bar pct={(g.saved / g.target) * 100} />
              <p className={g.late ? "text-warn text-xs" : "text-muted-foreground text-xs"}>
                {g.reached ? (
                  <span className="flex items-center gap-1 text-ok">
                    <Check className="size-3.5" /> Reached
                  </span>
                ) : g.late ? (
                  `The date has passed with ${pesos(g.left)} to go. Edit the goal to set a new date.`
                ) : g.perMonth ? (
                  `${pesos(g.left)} to go · about ${pesos(g.perMonth)} a month to make it`
                ) : (
                  `${pesos(g.left)} to go`
                )}
              </p>
            </Card>
          ))}
        </div>
      )}
      {ws && <GoalDialog ws={ws} goal={edit} open={open} onOpenChange={setOpen} />}
      {ws && <ContributeDialog ws={ws} goal={contrib} onOpenChange={(o) => !o && setContrib(null)} />}
      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={`Remove ${confirm?.name ?? "goal"}?`}
        description="Your accounts and transactions stay as they are."
        confirmLabel="Remove"
        onConfirm={() => confirm && del.mutate(confirm.id)}
      />
    </div>
  );
}

function GoalDialog({
  ws,
  goal,
  open,
  onOpenChange,
}: {
  ws: string;
  goal: SavingsGoal | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const accounts = (useAccounts(ws).data ?? []).filter((a) => !a.liability);
  const save = useSaveSavings(ws);
  const [name, setName] = useState("");
  const [target, setTarget] = useState("");
  const [date, setDate] = useState("");
  const [accountId, setAccountId] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    if (!open) return;
    setName(goal?.name ?? "");
    setTarget(goal ? pesoText(goal.target) : "");
    setDate(goal?.targetDate ?? "");
    setAccountId(goal?.account?.id ?? "");
    setError("");
  }, [open, goal]);
  const submit = async () => {
    const cents = parsePesos(target);
    if (!name.trim()) return setError("Name the goal");
    if (!cents) return setError("Enter the target amount");
    await save.mutateAsync({
      id: goal?.id,
      name: name.trim(),
      target: cents,
      targetDate: date || null,
      accountId: accountId || null,
    });
    onOpenChange(false);
  };
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={goal ? "Edit goal" : "New savings goal"}
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={save.isPending}>
            Save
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
        <Field id="goal-name" label="Name">
          <Input
            id="goal-name"
            maxLength={60}
            placeholder="Emergency fund"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError("");
            }}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="goal-target" label="Target">
            <PesoInput
              id="goal-target"
              value={target}
              onChange={(v) => {
                setTarget(v);
                setError("");
              }}
            />
          </Field>
          <Field id="goal-date" label="By (optional)">
            <DateField id="goal-date" value={date} onChange={setDate} clearable />
          </Field>
        </div>
        <Field
          id="goal-account"
          label="Linked account"
          help="Linked: progress is that account's balance. Not linked: add money by hand."
        >
          <AccountSelect
            id="goal-account"
            accounts={accounts}
            value={accountId}
            onChange={setAccountId}
            optional
            noneLabel="Not linked"
          />
        </Field>
        <FormError error={error} />
        <button type="submit" hidden />
      </form>
    </ResponsiveDialog>
  );
}

function ContributeDialog({
  ws,
  goal,
  onOpenChange,
}: {
  ws: string;
  goal: SavingsGoal | null;
  onOpenChange: (o: boolean) => void;
}) {
  const today = useToday();
  const add = useContribute(ws);
  const [dir, setDir] = useState<"in" | "out">("in");
  const [amount, setAmount] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    if (!goal) return;
    setDir("in");
    setAmount("");
    setError("");
  }, [goal]);
  const submit = async () => {
    const cents = parsePesos(amount);
    if (!goal) return;
    if (!cents) return setError("Enter an amount");
    if (dir === "out" && cents > goal.saved) return setError(`Only ${formatPesos(goal.saved)} is in this goal`);
    await add.mutateAsync({ id: goal.id, amount: dir === "in" ? cents : -cents, madeOn: today || undefined });
    onOpenChange(false);
  };
  return (
    <ResponsiveDialog
      open={!!goal}
      onOpenChange={onOpenChange}
      title={goal?.name ?? ""}
      description={goal ? `${pesos(goal.saved)} saved of ${pesos(goal.target)}` : undefined}
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={add.isPending}>
            Save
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
          value={dir}
          onValueChange={(v) => v && setDir(v as "in" | "out")}
          className="grid w-full grid-cols-2"
          aria-label="Add or take out"
        >
          <ToggleGroupItem value="in">Add</ToggleGroupItem>
          <ToggleGroupItem value="out">Take out</ToggleGroupItem>
        </ToggleGroup>
        <Field id="contrib-amount" label="Amount">
          <PesoInput
            id="contrib-amount"
            autoFocus
            value={amount}
            onChange={(v) => {
              setAmount(v);
              setError("");
            }}
          />
        </Field>
        <FormError error={error} />
        <button type="submit" hidden />
      </form>
    </ResponsiveDialog>
  );
}
