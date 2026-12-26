"use client";
import { type FoodSettingsInput, MEAL_LABEL, MEALS, type Meal } from "@gawi/validation";
import { BookmarkPlus, ChevronLeft, ChevronRight, Plus, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { PersonalOnly } from "@/components/common/personal-only";
import { ResponsiveDialog } from "@/components/common/responsive-dialog";
import { StatusArt } from "@/components/common/status-art";
import { useWorkspace } from "@/components/shell/workspace-context";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { addDaysLocal, longDate, num } from "@/lib/format";
import { useShowXp } from "@/lib/preferences";
import { useToday } from "@/lib/use-today";
import { cn } from "@/lib/utils";
import { AddFoodDialog } from "./add-food-dialog";
import {
  type FoodDay,
  type FoodGoals,
  type LogItem,
  useCopyDay,
  useCreateSavedMeal,
  useDeleteLog,
  useFoodDay,
  useSaveGoals,
  useUpdateLog,
} from "./api";

const r0 = (n: number) => num(Math.round(n));

export function FoodView() {
  const { workspace } = useWorkspace();
  const today = useToday();
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  if (workspace && workspace.kind !== "personal") return <PersonalOnly what="Meals and calories" />;
  const ws = workspace?.id;
  if (!ws || !today) return <Skeleton className="mx-auto h-[60svh] w-full max-w-5xl rounded-xl" />;
  const raw = params.get("date");
  const date = raw && /^\d{4}-\d{2}-\d{2}$/.test(raw) && raw <= today ? raw : today;
  const go = (d: string) => router.replace(d === today ? pathname : `${pathname}?date=${d}`, { scroll: false });
  return <FoodDayPage ws={ws} date={date} today={today} go={go} />;
}

function FoodDayPage({ ws, date, today, go }: { ws: string; date: string; today: string; go: (d: string) => void }) {
  const showXp = useShowXp();
  const q = useFoodDay(ws, date);
  const [add, setAdd] = useState<{ open: boolean; meal: Meal | null }>({ open: false, meal: null });
  const [goalsOpen, setGoalsOpen] = useState(false);
  const [edit, setEdit] = useState<LogItem | null>(null);
  const copy = useCopyDay(ws);
  const isToday = date === today;
  const yesterday = addDaysLocal(date, -1);
  const label = isToday ? "Today" : date === addDaysLocal(today, -1) ? "Yesterday" : longDate(date).split(",")[0];
  const openAdd = (meal: Meal | null) => setAdd({ open: true, meal });

  return (
    <div className="mx-auto grid w-full max-w-5xl grid-cols-[minmax(0,1fr)] gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-semibold text-2xl tracking-tight">Food</h1>
          <p className="text-muted-foreground text-sm">{longDate(date)}</p>
        </div>
        <FoodTabs active="day" />
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon" aria-label="Previous day" onClick={() => go(yesterday)}>
            <ChevronLeft />
          </Button>
          <span className="min-w-24 text-center font-medium text-sm">{label}</span>
          <Button
            variant="outline"
            size="icon"
            aria-label="Next day"
            disabled={isToday}
            onClick={() => go(addDaysLocal(date, 1))}
          >
            <ChevronRight />
          </Button>
          <Button className="ml-2" onClick={() => openAdd(null)}>
            <Plus /> Add food
          </Button>
        </div>
      </header>

      {q.isPending || !q.data ? (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <Skeleton className="h-72 rounded-xl" />
          <Skeleton className="h-96 rounded-xl" />
        </div>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <CaloriesCard day={q.data} onGoals={() => setGoalsOpen(true)} />
          {q.data.count === 0 ? (
            <Card className="grid justify-items-center gap-3 px-6 py-12 text-center">
              <StatusArt kind="empty" className="mb-1 w-24" />
              <p className="font-medium">Nothing logged {isToday ? "yet today" : "for this day"}</p>
              <p className="max-w-sm text-muted-foreground text-sm">
                Search a food or copy what you ate the day before.
                {isToday && showXp ? " Logging earns 5 XP, up to 5 times a day." : ""}
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                <Button onClick={() => openAdd(null)}>
                  <Plus /> Add food
                </Button>
                <Button
                  variant="outline"
                  disabled={copy.isPending}
                  onClick={() => copy.mutate({ from: yesterday, to: date })}
                >
                  Copy {isToday ? "yesterday" : "the day before"}
                </Button>
              </div>
            </Card>
          ) : (
            <MealsCard ws={ws} day={q.data} onAdd={openAdd} onEdit={setEdit} />
          )}
        </div>
      )}

      <AddFoodDialog
        ws={ws}
        date={date}
        meal={add.meal}
        open={add.open}
        onOpenChange={(o) => setAdd((s) => ({ ...s, open: o }))}
      />
      {q.data && <GoalsDialog ws={ws} goals={q.data.goals} open={goalsOpen} onOpenChange={setGoalsOpen} />}
      <EditDialog ws={ws} item={edit} onClose={() => setEdit(null)} />
      <FoodCredits />
    </div>
  );
}

/** Day and Week, as links so each view has its own address. */
export function FoodTabs({ active }: { active: "day" | "week" }) {
  const tab = (href: string, label: string, on: boolean) => (
    <Link
      href={href}
      aria-current={on ? "page" : undefined}
      className={cn(
        "rounded-md px-3 py-1.5 font-medium text-sm",
        on ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground",
      )}
    >
      {label}
    </Link>
  );
  return (
    <nav
      aria-label="Food views"
      className="order-last flex w-full gap-1 border-b pb-2 md:order-none md:w-auto md:border-0 md:pb-0"
    >
      {tab("/food", "Day", active === "day")}
      {tab("/food/week", "Week", active === "week")}
    </nav>
  );
}

/** Credit for the data sources, as their licences ask. */
export function FoodCredits() {
  return (
    <p className="text-muted-foreground text-xs">
      Food data:{" "}
      <a
        className="underline underline-offset-2"
        href="https://fdc.nal.usda.gov"
        target="_blank"
        rel="noopener noreferrer"
      >
        USDA FoodData Central
      </a>{" "}
      (public domain) and{" "}
      <a
        className="underline underline-offset-2"
        href="https://world.openfoodfacts.org"
        target="_blank"
        rel="noopener noreferrer"
      >
        Open Food Facts
      </a>{" "}
      (ODbL). Numbers are averages; real portions vary.
    </p>
  );
}

function SaveMealDialog({
  ws,
  date,
  meal,
  onClose,
}: {
  ws: string;
  date: string;
  meal: Meal | null;
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  const create = useCreateSavedMeal(ws);
  useEffect(() => {
    if (meal) setName(`Usual ${MEAL_LABEL[meal].toLowerCase()}`);
  }, [meal]);
  if (!meal) return null;
  const save = () => name.trim() && create.mutate({ name: name.trim(), date, meal }, { onSuccess: onClose });
  return (
    <ResponsiveDialog
      open={!!meal}
      onOpenChange={(o) => !o && onClose()}
      title={`Save ${MEAL_LABEL[meal].toLowerCase()} as a meal`}
      description="Its items, with these amounts, are added in one tap from Add food."
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} disabled={!name.trim() || create.isPending}>
            Save meal
          </Button>
        </div>
      }
    >
      <form
        className="grid gap-2 pb-1"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <Label htmlFor="meal-name">Name</Label>
        <Input
          id="meal-name"
          placeholder="Lunch at work"
          value={name}
          maxLength={60}
          onChange={(e) => setName(e.target.value)}
          autoFocus
        />
      </form>
    </ResponsiveDialog>
  );
}

function MacroBar({
  name,
  value,
  goal,
  complete,
}: {
  name: string;
  value: number;
  goal: number | null;
  complete: boolean;
}) {
  return (
    <div className="grid gap-1.5">
      <div className="flex justify-between gap-2 text-xs">
        <span className="text-muted-foreground">{name}</span>
        <span className="tabular-nums">
          {complete ? "" : "at least "}
          {r0(value)}
          {goal ? ` / ${num(goal)}` : ""} g
        </span>
      </div>
      {goal ? (
        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-food/70"
            style={{ width: `${Math.min(100, (value / goal) * 100)}%` }}
          />
        </div>
      ) : null}
    </div>
  );
}

function CaloriesCard({ day, onGoals }: { day: FoodDay; onGoals: () => void }) {
  const t = day.totals;
  const goal = day.goals.calorieGoal;
  const left = goal ? goal - t.kcal : null;
  const over = left != null && left < 0;
  return (
    <Card className="grid gap-5 p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-medium">Calories</h2>
          <p className="text-muted-foreground text-sm">{goal ? `Goal ${num(goal)} kcal a day` : "No daily goal yet"}</p>
        </div>
        <Button variant="ghost" size="sm" onClick={onGoals}>
          {goal ? "Edit goals" : "Set a goal"}
        </Button>
      </div>
      <div className="grid gap-2">
        <p className="flex items-baseline gap-2">
          <span className="font-semibold text-4xl tabular-nums tracking-tight">{r0(t.kcal)}</span>
          <span className="text-muted-foreground text-sm">kcal eaten</span>
        </p>
        {goal != null && left != null && (
          <>
            <div className="flex justify-between gap-2 text-sm">
              <span>
                <b className={cn("font-semibold tabular-nums", over && "text-warn")}>{r0(Math.abs(left))}</b>{" "}
                {over ? "kcal over" : "kcal left"}
              </span>
              <span className="text-muted-foreground tabular-nums">{Math.round((t.kcal / goal) * 100)}% of goal</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-muted">
              <div
                className={cn("h-full rounded-full", over ? "bg-warn" : "bg-food")}
                style={{ width: `${Math.min(100, (t.kcal / goal) * 100)}%` }}
              />
            </div>
            {over && (
              <p className="rounded-md border border-warn/30 bg-warn-bg px-3 py-2 text-sm">
                {r0(-left)} kcal over today. One day does not change your week.
              </p>
            )}
          </>
        )}
      </div>
      <div className="grid gap-3">
        <MacroBar name="Protein" value={t.protein} goal={day.goals.proteinGoal} complete={t.macrosComplete} />
        <MacroBar name="Carbs" value={t.carbs} goal={day.goals.carbsGoal} complete={t.macrosComplete} />
        <MacroBar name="Fat" value={t.fat} goal={day.goals.fatGoal} complete={t.macrosComplete} />
        {!t.macrosComplete && (
          <p className="text-muted-foreground text-xs">
            Some of your own foods have no macro values, so these are a floor.
          </p>
        )}
      </div>
    </Card>
  );
}

function MealsCard({
  ws,
  day,
  onAdd,
  onEdit,
}: {
  ws: string;
  day: FoodDay;
  onAdd: (m: Meal) => void;
  onEdit: (i: LogItem) => void;
}) {
  const del = useDeleteLog(ws);
  const [saving, setSaving] = useState<Meal | null>(null);
  return (
    <Card className="gap-0 p-0">
      <div className="flex items-center justify-between gap-3 border-b px-5 py-4">
        <div>
          <h2 className="font-medium">Meals</h2>
          <p className="text-muted-foreground text-sm">
            {day.count} {day.count === 1 ? "item" : "items"} logged
          </p>
        </div>
      </div>
      {MEALS.map((m) => {
        const meal = day.meals[m];
        return (
          <section key={m} className="border-b last:border-b-0">
            <div className="flex items-center justify-between gap-3 px-5 pt-3 pb-1">
              <h3 className="font-medium text-sm">{MEAL_LABEL[m]}</h3>
              <div className="flex items-center gap-1">
                <span className="text-muted-foreground text-xs tabular-nums">
                  {meal.items.length ? `${r0(meal.kcal)} kcal` : "No items"}
                </span>
                {meal.items.length > 0 && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-7"
                    aria-label={`Save ${MEAL_LABEL[m]} as a meal`}
                    title="Save as a meal"
                    onClick={() => setSaving(m)}
                  >
                    <BookmarkPlus className="size-4" />
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-7"
                  aria-label={`Add to ${MEAL_LABEL[m]}`}
                  onClick={() => onAdd(m)}
                >
                  <Plus className="size-4" />
                </Button>
              </div>
            </div>
            <ul className="pb-2">
              {meal.items.map((i) => (
                <li key={i.id} className="group flex min-w-0 items-center gap-2 px-3">
                  <button
                    type="button"
                    onClick={() => onEdit(i)}
                    className="flex min-w-0 flex-1 items-center gap-3 rounded-md px-2 py-2 text-left hover:bg-muted"
                  >
                    <span className="grid min-w-0 flex-1 gap-0.5">
                      <span className="truncate text-sm">{i.name}</span>
                      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground text-xs">
                        {i.amountText}
                      </span>
                    </span>
                    <span className="shrink-0 text-sm tabular-nums">{r0(i.kcal)} kcal</span>
                  </button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-7 shrink-0 text-muted-foreground"
                    aria-label={`Remove ${i.name}`}
                    onClick={() => del.mutate(i)}
                  >
                    <X className="size-4" />
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <SaveMealDialog ws={ws} date={day.date} meal={saving} onClose={() => setSaving(null)} />
    </Card>
  );
}

function EditDialog({ ws, item, onClose }: { ws: string; item: LogItem | null; onClose: () => void }) {
  const [qty, setQty] = useState("");
  const [meal, setMeal] = useState<Meal>("lunch");
  const upd = useUpdateLog(ws);
  useEffect(() => {
    if (item) {
      setQty(String(item.quantity));
      setMeal(item.meal);
    }
  }, [item]);
  if (!item) return null;
  const n = Number(qty);
  const valid = Number.isFinite(n) && n > 0 && n <= 5000;
  const unit =
    item.unitLabel === "g"
      ? "Grams"
      : item.unitLabel.startsWith("serving")
        ? "Servings"
        : `How many (${item.unitLabel})`;
  const save = () =>
    upd.mutate(
      { id: item.id, ...(n !== item.quantity ? { quantity: n } : {}), ...(meal !== item.meal ? { meal } : {}) },
      { onSuccess: onClose },
    );
  return (
    <ResponsiveDialog
      open={!!item}
      onOpenChange={(o) => !o && onClose()}
      title={item.name}
      description={`${item.amountText} · ${r0(item.kcal)} kcal. Values scale from what you logged.`}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} disabled={!valid || upd.isPending}>
            Save
          </Button>
        </div>
      }
    >
      <form
        className="grid grid-cols-2 gap-3 pb-1"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) save();
        }}
      >
        <div className="grid gap-2">
          <Label htmlFor="edit-qty">{unit}</Label>
          <Input
            id="edit-qty"
            placeholder="1"
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            value={qty}
            onChange={(e) => setQty(e.target.value)}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="edit-meal">Meal</Label>
          <Select value={meal} onValueChange={(v) => setMeal(v as Meal)}>
            <SelectTrigger id="edit-meal" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {MEALS.map((m) => (
                <SelectItem key={m} value={m}>
                  {MEAL_LABEL[m]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <button type="submit" hidden />
      </form>
    </ResponsiveDialog>
  );
}

function GoalsDialog({
  ws,
  goals,
  open,
  onOpenChange,
}: {
  ws: string;
  goals: FoodGoals;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const keys = ["calorieGoal", "proteinGoal", "carbsGoal", "fatGoal"] as const;
  const [v, setV] = useState<Record<(typeof keys)[number], string>>({
    calorieGoal: "",
    proteinGoal: "",
    carbsGoal: "",
    fatGoal: "",
  });
  const save = useSaveGoals(ws);
  useEffect(() => {
    if (open)
      setV({
        calorieGoal: goals.calorieGoal?.toString() ?? "",
        proteinGoal: goals.proteinGoal?.toString() ?? "",
        carbsGoal: goals.carbsGoal?.toString() ?? "",
        fatGoal: goals.fatGoal?.toString() ?? "",
      });
  }, [open, goals]);
  const parsed = Object.fromEntries(
    keys.map((k) => [k, v[k].trim() === "" ? null : Math.round(Number(v[k]))]),
  ) as FoodSettingsInput;
  const valid = keys.every((k) => parsed[k] == null || (Number.isFinite(parsed[k]) && parsed[k]! >= 0));
  const submit = () => save.mutate(parsed, { onSuccess: () => onOpenChange(false) });
  const field = (k: (typeof keys)[number], label: string, ph: string) => (
    <div className="grid gap-2">
      <Label htmlFor={`goal-${k}`}>{label}</Label>
      <Input
        id={`goal-${k}`}
        inputMode="numeric"
        placeholder={ph}
        value={v[k]}
        onChange={(e) => setV({ ...v, [k]: e.target.value })}
      />
    </div>
  );
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Daily goals"
      description="Your own numbers. Leave any blank to just track it. If you have a health condition, ask a doctor or dietitian what fits you."
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={!valid || save.isPending}>
            Save goals
          </Button>
        </div>
      }
    >
      <form
        className="grid gap-4 pb-1"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) submit();
        }}
      >
        {field("calorieGoal", "Calories (kcal a day)", "1800")}
        <div className="grid grid-cols-3 gap-3">
          {field("proteinGoal", "Protein (g)", "Optional")}
          {field("carbsGoal", "Carbs (g)", "Optional")}
          {field("fatGoal", "Fat (g)", "Optional")}
        </div>
        <button type="submit" hidden />
      </form>
    </ResponsiveDialog>
  );
}
