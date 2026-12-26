"use client";
import {
  FOOD_SOURCE_LABEL,
  type FoodSource,
  MEAL_LABEL,
  MEALS,
  type Meal,
  qtyText,
  scaleNutrition,
} from "@gawi/validation";
import { ChevronLeft, ScanBarcode, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { ResponsiveDialog } from "@/components/common/responsive-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { num } from "@/lib/format";
import { useShowXp } from "@/lib/preferences";
import {
  type Food,
  lookupBarcode,
  useAddLog,
  useCreateFood,
  useFoodSearch,
  useLogSavedMeal,
  useSavedMeals,
} from "./api";
import { FoodThumb, foodPhoto } from "./food-thumb";

const GRAMS = "grams";
const SERVING = "serving";

export function SourceBadge({ source }: { source: string }) {
  return (
    <Badge variant="outline" className="shrink-0 font-normal text-muted-foreground">
      {FOOD_SOURCE_LABEL[source as FoodSource] ?? source}
    </Badge>
  );
}

/** A guess at the meal from the time of day, so the common case needs no choice. */
export function mealNow(): Meal {
  const h = new Date().getHours();
  return h < 10 ? "breakfast" : h < 15 ? "lunch" : h < 21 ? "dinner" : "snack";
}

function useDebounced<T>(value: T, ms = 200) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** A whole "medium" item reads more naturally than USDA's first row (often "1 cup, mashed"). */
const mainPortion = (f: Food) => f.portions.find((p) => /^1 medium\b/.test(p.label)) ?? f.portions[0];
const defaultUnit = (f: Food) => (f.basis === "per_serving" ? SERVING : (mainPortion(f)?.id ?? GRAMS));
const defaultQty = (unit: string) => (unit === GRAMS ? "100" : "1");
const kcalPreview = (f: Food) =>
  f.basis === "per_serving"
    ? `${num(Math.round(f.kcal))} kcal · ${f.servingLabel}`
    : mainPortion(f)
      ? `${num(Math.round((f.kcal * mainPortion(f)!.grams) / 100))} kcal · ${mainPortion(f)!.label}`
      : `${num(Math.round(f.kcal))} kcal · 100 g`;

type Step = { kind: "search" } | { kind: "portion"; food: Food } | { kind: "custom" } | { kind: "barcode" };

export function AddFoodDialog({
  ws,
  date,
  meal,
  open,
  onOpenChange,
  initialQuery,
  servings,
}: {
  ws: string;
  date: string;
  meal: Meal | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  /** From Quick log: what to search for and how many were eaten. */
  initialQuery?: string;
  servings?: number;
}) {
  const [step, setStep] = useState<Step>({ kind: "search" });
  const [q, setQ] = useState("");
  const [chosenMeal, setChosenMeal] = useState<Meal>(meal ?? mealNow());
  useEffect(() => {
    if (open) {
      setStep({ kind: "search" });
      setQ(initialQuery ?? "");
      setChosenMeal(meal ?? mealNow());
    }
  }, [open, meal, initialQuery]);
  const close = () => onOpenChange(false);

  if (step.kind === "portion")
    return (
      <PortionStep
        ws={ws}
        date={date}
        food={step.food}
        meal={chosenMeal}
        onMeal={setChosenMeal}
        open={open}
        onOpenChange={onOpenChange}
        onBack={() => setStep({ kind: "search" })}
        onDone={close}
        servings={servings}
      />
    );
  if (step.kind === "barcode")
    return (
      <BarcodeStep
        ws={ws}
        open={open}
        onOpenChange={onOpenChange}
        onBack={() => setStep({ kind: "search" })}
        onFound={(food) => setStep({ kind: "portion", food })}
        onCustom={() => setStep({ kind: "custom" })}
      />
    );
  if (step.kind === "custom")
    return (
      <CustomStep
        ws={ws}
        initialName={q}
        open={open}
        onOpenChange={onOpenChange}
        onBack={() => setStep({ kind: "search" })}
        onCreated={(food) => setStep({ kind: "portion", food })}
      />
    );
  return (
    <SearchStep
      ws={ws}
      q={q}
      setQ={setQ}
      open={open}
      onOpenChange={onOpenChange}
      onPick={(food) => setStep({ kind: "portion", food })}
      onCustom={() => setStep({ kind: "custom" })}
      onBarcode={() => setStep({ kind: "barcode" })}
      date={date}
      meal={chosenMeal}
      onMeal={setChosenMeal}
    />
  );
}

function MealSelect({ id, meal, onMeal }: { id: string; meal: Meal; onMeal: (m: Meal) => void }) {
  return (
    <Select value={meal} onValueChange={(v) => onMeal(v as Meal)}>
      <SelectTrigger id={id} className="w-full">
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
  );
}

function SearchStep({
  ws,
  q,
  setQ,
  open,
  onOpenChange,
  onPick,
  onCustom,
  onBarcode,
  date,
  meal,
  onMeal,
}: {
  ws: string;
  q: string;
  setQ: (v: string) => void;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onPick: (f: Food) => void;
  onCustom: () => void;
  onBarcode: () => void;
  date: string;
  meal: Meal;
  onMeal: (m: Meal) => void;
}) {
  const showXp = useShowXp();
  const dq = useDebounced(q.trim());
  const res = useFoodSearch(ws, dq, open);
  const saved = useSavedMeals(ws, open);
  const logSaved = useLogSavedMeal(ws);
  const meals = !dq ? (saved.data ?? []) : [];
  const foods = res.data?.foods ?? [];
  const recent = res.data?.recent;
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Add food"
      description={`Search first, then pick a portion.${showXp ? " Logging earns 5 XP, up to 5 times a day." : ""}`}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={onBarcode}>
            <ScanBarcode /> Barcode
          </Button>
          <Button variant="outline" onClick={onCustom}>
            Create custom food
          </Button>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </div>
      }
    >
      <div className="grid gap-3 pb-1">
        {/* Pinned while a long result list scrolls under it, so the search can be changed without scrolling back. */}
        <div className="-mx-4 -mt-1 md:-top-1 sticky top-0 z-10 grid grid-cols-[minmax(0,1fr)_9rem] items-end gap-2 border-transparent bg-popover px-4 pt-1 pb-2">
          <div className="relative">
            <Search className="-translate-y-1/2 pointer-events-none absolute top-1/2 left-2.5 size-4 text-muted-foreground" />
            <Input
              aria-label="Search foods"
              placeholder="Search foods, for example rice or banana"
              className="pl-8"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              autoFocus
              autoComplete="off"
            />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="search-meal" className="text-muted-foreground text-xs">
              Adding to
            </Label>
            <MealSelect id="search-meal" meal={meal} onMeal={onMeal} />
          </div>
        </div>
        {meals.length > 0 && (
          <div className="grid gap-1">
            <p className="text-muted-foreground text-xs">Saved meals, added in one tap</p>
            {meals.map((m) => (
              <button
                key={m.id}
                type="button"
                disabled={logSaved.isPending}
                onClick={() => logSaved.mutate({ id: m.id, date, meal }, { onSuccess: () => onOpenChange(false) })}
                className="flex min-w-0 items-center gap-3 rounded-md px-2 py-2 text-left hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
              >
                <span className="grid min-w-0 flex-1">
                  <span className="truncate font-medium text-sm">{m.name}</span>
                  <span className="truncate text-muted-foreground text-xs">
                    {num(m.kcal)} kcal · {m.items.map((i) => i.name).join(", ")}
                  </span>
                </span>
                <span className="shrink-0 text-muted-foreground text-xs">
                  {m.items.length} {m.items.length === 1 ? "item" : "items"}
                </span>
              </button>
            ))}
          </div>
        )}
        {res.isPending ? (
          <div className="grid gap-2">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : dq && !foods.length ? (
          <div className="grid justify-items-center gap-2 py-6 text-center">
            <p className="font-medium text-sm">No foods match “{dq}”</p>
            <p className="max-w-xs text-muted-foreground text-sm">
              Try a broader word, or add it yourself. Your own foods are saved and show up in later searches.
            </p>
            <Button variant="outline" size="sm" onClick={onCustom}>
              Create “{dq}”
            </Button>
          </div>
        ) : (
          <div className="grid gap-1">
            {recent ? (
              <p className="text-muted-foreground text-xs">
                {foods.length
                  ? "Foods you log often"
                  : "Type to search everyday foods, packaged products, or McDonald's and Starbucks menu items."}
              </p>
            ) : (
              foods.some((f) => f.source === "usda") && (
                // Named once for the list, not on every row: the rows stay about the food.
                <p className="text-muted-foreground text-xs">
                  {foods.length} {foods.length === 1 ? "food" : "foods"}, from USDA FoodData Central unless marked
                </p>
              )
            )}
            {foods.map((f, i) => (
              <button
                key={f.id}
                type="button"
                onClick={() => onPick(f)}
                className="flex min-w-0 items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
              >
                <FoodThumb food={f} eager={i < 12} />
                <span className="grid min-w-0 flex-1">
                  <span className="truncate font-medium text-sm">
                    {f.name}
                    {f.brand ? <span className="font-normal text-muted-foreground"> · {f.brand}</span> : null}
                  </span>
                  <span className="truncate text-muted-foreground text-xs">{kcalPreview(f)}</span>
                </span>
                {/* Restaurant rows already name the chain beside the food. */}
                {f.source !== "usda" && f.source !== "restaurant" && <SourceBadge source={f.source} />}
              </button>
            ))}
          </div>
        )}
      </div>
    </ResponsiveDialog>
  );
}

function PortionStep({
  ws,
  date,
  food,
  meal,
  onMeal,
  open,
  onOpenChange,
  onBack,
  onDone,
  servings,
}: {
  ws: string;
  date: string;
  food: Food;
  meal: Meal;
  onMeal: (m: Meal) => void;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onBack: () => void;
  onDone: () => void;
  servings?: number;
}) {
  const [unit, setUnit] = useState(defaultUnit(food));
  // "2 pandesal" from Quick log means two of the usual portion, never 2 grams.
  const [qty, setQty] = useState(
    servings && servings !== 1 && defaultUnit(food) !== GRAMS ? String(servings) : defaultQty(defaultUnit(food)),
  );
  const add = useAddLog(ws);
  const amount = Number(qty);
  const valid = Number.isFinite(amount) && amount > 0 && amount <= 5000;
  const portion = food.portions.find((p) => p.id === unit);
  const grams = unit === GRAMS ? amount : portion ? portion.grams * amount : null;
  const n = valid ? scaleNutrition(food, food.basis === "per_serving" ? amount : (grams ?? 0)) : null;
  const per =
    food.basis === "per_serving"
      ? `Values per serving (${food.servingLabel})`
      : `Values per 100 g: ${num(food.kcal)} kcal`;
  const units = useMemo(
    () =>
      food.basis === "per_serving"
        ? [{ id: SERVING, label: food.servingLabel ?? "serving" }]
        : [...food.portions.map((p) => ({ id: p.id, label: p.label })), { id: GRAMS, label: "grams" }],
    [food],
  );
  const save = () =>
    add.mutate(
      {
        date,
        meal,
        foodId: food.id,
        portionId: unit === GRAMS || unit === SERVING ? null : unit,
        quantity: amount,
      },
      { onSuccess: onDone },
    );
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={food.name}
      description={`Source: ${FOOD_SOURCE_LABEL[food.source as FoodSource] ?? food.source}. ${per}.`}
      footer={
        <div className="flex flex-wrap justify-between gap-2">
          <Button variant="ghost" onClick={onBack}>
            <ChevronLeft /> Back to results
          </Button>
          <Button onClick={save} disabled={!valid || add.isPending}>
            Add to log
          </Button>
        </div>
      }
    >
      <form
        className="grid gap-4 pb-1"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) save();
        }}
      >
        {foodPhoto(food) && (
          // A bigger look before logging, so people can tell it's the right food.
          <div className="flex items-center gap-3">
            <FoodThumb food={food} eager className="size-24 rounded-2xl" />
            <p className="text-muted-foreground text-xs">
              {food.brand ? <span className="block font-medium text-foreground text-sm">{food.brand}</span> : null}
              {food.source === "off"
                ? "Photo from Open Food Facts (CC BY-SA)."
                : "Sample photo. Your portion may look different."}
            </p>
          </div>
        )}
        {food.source === "off" && (
          <p className="text-muted-foreground text-xs">
            Data from{" "}
            <a
              className="underline underline-offset-2"
              href={`https://world.openfoodfacts.org/product/${food.sourceRef}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              Open Food Facts
            </a>{" "}
            (ODbL), added by its community. Check it against the label.
          </p>
        )}
        {food.source === "restaurant" && food.sourceName && (
          // Restaurant numbers are the chain's own, so say whose and how they were measured.
          <p className="text-muted-foreground text-xs">{food.sourceName}. Your order may differ if you change it.</p>
        )}
        <div className="grid gap-2">
          <Label>Portion</Label>
          <ToggleGroup
            type="single"
            variant="outline"
            value={unit}
            onValueChange={(v) => {
              if (!v) return;
              if ((v === GRAMS) !== (unit === GRAMS)) setQty(defaultQty(v));
              setUnit(v);
            }}
            className="flex flex-wrap justify-start"
            aria-label="Portion"
          >
            {units.map((u) => (
              <ToggleGroupItem key={u.id} value={u.id} className="h-8 flex-none px-3 text-xs">
                {u.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          {portion && (
            <p className="text-muted-foreground text-xs">
              {portion.label} = {qtyText(portion.grams)} g
              {food.source === "usda" ? ", as measured by USDA" : food.source === "off" ? ", from the label" : ""}
            </p>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-2">
            <Label htmlFor="food-qty">{unit === GRAMS ? "Grams" : "How many"}</Label>
            <Input
              id="food-qty"
              placeholder="1"
              type="number"
              inputMode="decimal"
              min="0"
              step={unit === GRAMS ? 10 : 0.5}
              value={qty}
              onChange={(e) => setQty(e.target.value)}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="food-meal">Meal</Label>
            <Select value={meal} onValueChange={(v) => onMeal(v as Meal)}>
              <SelectTrigger id="food-meal" className="w-full">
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
        </div>
        <div className="rounded-lg border bg-muted/40 p-3">
          {n ? (
            <>
              <p className="flex items-baseline gap-2">
                <span className="font-semibold text-2xl tabular-nums">{num(Math.round(n.kcal))}</span>
                <span className="text-muted-foreground text-sm">
                  kcal{grams != null ? ` · ${num(Math.round(grams))} g` : ""}
                </span>
              </p>
              <p className="text-muted-foreground text-xs tabular-nums">
                Protein {macro(n.protein)} · Carbs {macro(n.carbs)} · Fat {macro(n.fat)}
              </p>
            </>
          ) : (
            <p className="text-muted-foreground text-sm">Enter an amount above 0</p>
          )}
        </div>
      </form>
    </ResponsiveDialog>
  );
}

const macro = (v: number | null) => (v == null ? "not known" : `${v.toFixed(1)} g`);

function CustomStep({
  ws,
  initialName,
  open,
  onOpenChange,
  onBack,
  onCreated,
}: {
  ws: string;
  initialName: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onBack: () => void;
  onCreated: (f: Food) => void;
}) {
  const [v, setV] = useState({ name: initialName, servingLabel: "", kcal: "", protein: "", carbs: "", fat: "" });
  const [err, setErr] = useState<Record<string, string>>({});
  const create = useCreateFood(ws);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value });
  const opt = (s: string) => (s.trim() === "" ? null : Number(s));
  const save = () => {
    const e: Record<string, string> = {};
    if (!v.name.trim()) e.name = "Give it a name";
    if (!v.servingLabel.trim()) e.servingLabel = "Say what one serving is, for example 1 bowl";
    const kcal = Number(v.kcal);
    if (v.kcal.trim() === "" || !Number.isFinite(kcal) || kcal < 0 || kcal > 5000)
      e.kcal = "Enter calories from 0 to 5,000";
    for (const k of ["protein", "carbs", "fat"] as const) {
      const x = opt(v[k]);
      if (x != null && (!Number.isFinite(x) || x < 0 || x > 1000)) e[k] = "0 to 1,000 g";
    }
    setErr(e);
    if (Object.keys(e).length) return;
    create.mutate(
      {
        name: v.name.trim(),
        servingLabel: v.servingLabel.trim(),
        kcal,
        protein: opt(v.protein),
        carbs: opt(v.carbs),
        fat: opt(v.fat),
      },
      { onSuccess: (food) => onCreated(food as Food) },
    );
  };
  const field = (k: keyof typeof v, label: string, ph: string, mode?: "decimal" | "numeric") => (
    <div className="grid gap-2">
      <Label htmlFor={`cf-${k}`}>{label}</Label>
      <Input id={`cf-${k}`} value={v[k]} onChange={set(k)} placeholder={ph} inputMode={mode} aria-invalid={!!err[k]} />
      {err[k] && <p className="text-destructive text-xs">{err[k]}</p>}
    </div>
  );
  return (
    <ResponsiveDialog
      guard
      open={open}
      onOpenChange={onOpenChange}
      title="Create custom food"
      description="For something you cook or buy often. Saved to your foods and shown in search. Use the numbers on the label or your recipe."
      footer={
        <div className="flex flex-wrap justify-between gap-2">
          <Button variant="ghost" onClick={onBack}>
            Cancel
          </Button>
          <Button onClick={save} disabled={create.isPending}>
            Save food
          </Button>
        </div>
      }
    >
      <form
        className="grid gap-4 pb-1"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        {field("name", "Name", "Mama's kare-kare")}
        <div className="grid grid-cols-2 gap-3">
          {field("servingLabel", "Serving", "1 bowl")}
          {field("kcal", "Calories per serving", "450", "numeric")}
        </div>
        <div className="grid grid-cols-3 gap-3">
          {field("protein", "Protein (g)", "Optional", "decimal")}
          {field("carbs", "Carbs (g)", "Optional", "decimal")}
          {field("fat", "Fat (g)", "Optional", "decimal")}
        </div>
        <p className="text-muted-foreground text-xs">
          Leave a macro empty if you don't know it. Foods you create are always labelled My food.
        </p>
        <button type="submit" hidden />
      </form>
    </ResponsiveDialog>
  );
}

function BarcodeStep({
  ws,
  open,
  onOpenChange,
  onBack,
  onFound,
  onCustom,
}: {
  ws: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onBack: () => void;
  onFound: (f: Food) => void;
  onCustom: () => void;
}) {
  const [code, setCode] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const digits = code.replace(/\s+/g, "");
  const valid = /^\d{8,14}$/.test(digits);
  const look = async () => {
    if (!valid) return setErr("A barcode is 8 to 14 digits, the numbers printed under the bars");
    setBusy(true);
    setErr(null);
    try {
      onFound((await lookupBarcode(ws, digits)) as Food);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Look up a barcode"
      description="Type the numbers under the barcode. Products come from Open Food Facts, a free database built by its community."
      footer={
        <div className="flex flex-wrap justify-between gap-2">
          <Button variant="ghost" onClick={onBack}>
            <ChevronLeft /> Back
          </Button>
          <Button onClick={look} disabled={busy}>
            {busy ? "Looking up" : "Look up"}
          </Button>
        </div>
      }
    >
      <form
        className="grid gap-3 pb-1"
        onSubmit={(e) => {
          e.preventDefault();
          void look();
        }}
      >
        <div className="grid gap-2">
          <Label htmlFor="barcode">Barcode number</Label>
          <Input
            id="barcode"
            inputMode="numeric"
            autoComplete="off"
            placeholder="8 to 14 digits"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            aria-invalid={!!err}
            autoFocus
          />
        </div>
        {err && (
          <div className="grid gap-2 rounded-md border p-3 text-sm" role="alert">
            <p>{err}</p>
            <div>
              <Button type="button" variant="outline" size="sm" onClick={onCustom}>
                Create custom food
              </Button>
            </div>
          </div>
        )}
        <button type="submit" hidden />
      </form>
    </ResponsiveDialog>
  );
}
