"use client";
import { formatPesos, parsePesos } from "@gawi/validation";
import { ChevronLeft, ChevronRight, MoreHorizontal, PiggyBank, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { Empty } from "@/components/common/empty";
import { ResponsiveDialog } from "@/components/common/responsive-dialog";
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
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useToday } from "@/lib/use-today";
import { cn } from "@/lib/utils";
import { type Budget, useBudgets, useCategories, useDeleteBudget, useSaveBudget } from "./api";
import { Amount, Bar, monthName, pesos, shiftMonth } from "./display";
import { MoneyHeader } from "./money-nav";

export function BudgetsView() {
  const { workspace } = useWorkspace();
  const ws = workspace?.id;
  const today = useToday();
  const [month, setMonth] = useState<string | undefined>();
  const ym = month ?? today.slice(0, 7);
  const current = ym === today.slice(0, 7);
  const budgets = useBudgets(ws, month);
  const del = useDeleteBudget(ws ?? "");
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState<Budget | null>(null);
  const list = budgets.data ?? [];
  const totalLimit = list.reduce((s, b) => s + b.limit, 0);
  const totalSpent = list.reduce((s, b) => s + b.spent, 0);

  return (
    <div className="mx-auto grid w-full min-w-0 max-w-3xl grid-cols-[minmax(0,1fr)] gap-5">
      <MoneyHeader
        title="Budgets"
        sub="Monthly limits per category. Transfers are not counted."
        actions={
          <Button
            size="sm"
            onClick={() => {
              setEdit(null);
              setOpen(true);
            }}
          >
            <Plus /> New budget
          </Button>
        }
      />
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            className="size-8"
            aria-label="Previous month"
            onClick={() => setMonth(shiftMonth(ym, -1))}
          >
            <ChevronLeft />
          </Button>
          <span className="min-w-32 text-center font-medium text-sm">{ym && monthName(ym, { year: true })}</span>
          <Button
            variant="ghost"
            size="icon"
            className="size-8"
            aria-label="Next month"
            disabled={current}
            onClick={() => setMonth(shiftMonth(ym, 1))}
          >
            <ChevronRight />
          </Button>
        </div>
        {list.length > 0 && (
          <p className="text-muted-foreground text-sm">
            <Amount value={totalSpent} className="text-foreground" /> of <Amount value={totalLimit} />
          </p>
        )}
      </div>

      {!budgets.data ? (
        <div className="grid gap-3">
          <Skeleton className="h-20 rounded-xl" />
          <Skeleton className="h-20 rounded-xl" />
        </div>
      ) : list.length === 0 ? (
        <Empty
          icon={PiggyBank}
          title="No budgets yet"
          action={
            <Button size="sm" onClick={() => setOpen(true)}>
              <Plus /> New budget
            </Button>
          }
        >
          Set a monthly limit for a category, such as Dining out. Gawi shows what is left as you log spending.
        </Empty>
      ) : (
        <Card className="gap-0 p-0">
          <ul className="divide-y">
            {list.map((b) => {
              const pct = (b.spent / b.limit) * 100;
              const over = b.spent > b.limit;
              const near = !over && pct >= 80;
              return (
                <li key={b.id} className="grid gap-2 px-4 py-3.5">
                  <div className="flex items-center gap-3">
                    <span className="min-w-0 flex-1 truncate font-medium text-sm">{b.category}</span>
                    <span className="text-muted-foreground text-sm">
                      <Amount value={b.spent} className="text-foreground" /> of <Amount value={b.limit} />
                    </span>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="size-7" aria-label={`More for ${b.category}`}>
                          <MoreHorizontal />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem
                          onSelect={() => {
                            setEdit(b);
                            setOpen(true);
                          }}
                        >
                          Change limit
                        </DropdownMenuItem>
                        <DropdownMenuItem variant="destructive" onSelect={() => del.mutate(b.id)}>
                          Remove budget
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                  <Bar pct={pct} over={over} />
                  <p
                    className={cn("text-xs", over ? "text-destructive" : near ? "text-warn" : "text-muted-foreground")}
                  >
                    {over
                      ? `${pesos(b.spent - b.limit)} over`
                      : `${pesos(b.limit - b.spent)} left${near ? `, ${Math.round(pct)}% used` : ""}`}
                  </p>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
      {ws && (
        <BudgetDialog ws={ws} budget={edit} taken={list.map((b) => b.categoryId)} open={open} onOpenChange={setOpen} />
      )}
    </div>
  );
}

function BudgetDialog({
  ws,
  budget,
  taken,
  open,
  onOpenChange,
}: {
  ws: string;
  budget: Budget | null;
  taken: string[];
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const cats = (useCategories(ws).data ?? []).filter(
    (c) => c.kind === "expense" && (c.id === budget?.categoryId || !taken.includes(c.id)),
  );
  const save = useSaveBudget(ws);
  const [categoryId, setCategoryId] = useState("");
  const [limit, setLimit] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    if (!open) return;
    setCategoryId(budget?.categoryId ?? "");
    setLimit(budget ? formatPesos(budget.limit).replace("₱", "") : "");
    setError("");
  }, [open, budget]);
  const submit = async () => {
    const cents = parsePesos(limit);
    if (!categoryId) return setError("Pick a category");
    if (!cents) return setError("Enter a monthly limit like 5,000.00");
    await save.mutateAsync({ id: budget?.id, categoryId, monthlyLimit: cents });
    onOpenChange(false);
  };
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={budget ? `${budget.category} budget` : "New budget"}
      description="The limit applies to every month."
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
        {!budget && (
          <div className="grid gap-2">
            <Label htmlFor="bud-cat">Category</Label>
            <Select
              value={categoryId}
              onValueChange={(v) => {
                setCategoryId(v);
                setError("");
              }}
            >
              <SelectTrigger id="bud-cat" className="w-full">
                <SelectValue placeholder="Pick a category" />
              </SelectTrigger>
              <SelectContent>
                {cats.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        <div className="grid gap-2">
          <Label htmlFor="bud-limit">Monthly limit</Label>
          <div className="relative">
            <span className="-translate-y-1/2 pointer-events-none absolute top-1/2 left-3 text-muted-foreground text-sm">
              ₱
            </span>
            <Input
              id="bud-limit"
              inputMode="decimal"
              placeholder="0.00"
              className="pl-7 font-mono tabular-nums"
              value={limit}
              onChange={(e) => {
                setLimit(e.target.value);
                setError("");
              }}
            />
          </div>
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
