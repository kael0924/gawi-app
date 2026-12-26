"use client";
import { CURRENCIES, formatPesos } from "@gawi/validation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { type Overview, type RateRow, useRates, useSavePrefs, useSaveRate } from "./api";
import { monthName } from "./display";

/** "Philippine pesos", "US dollars". */
const plural = (code: string) => {
  const n = CURRENCIES.find((c) => c.code === code)?.name ?? code;
  return n === code ? n : `${n}s`;
};

/**
 * The money overview: each total on its own, side by side and never subtracted from each other, so nothing here
 * is ever a minus. Your money, then what you owe split into credit cards, loans and people.
 */
export function TotalsCard({
  ws,
  data,
  ym,
  current,
  onEditAccount,
}: {
  ws: string;
  data: Overview;
  ym: string;
  current: boolean;
  onEditAccount?: (a: Overview["accounts"][number]) => void;
}) {
  const [main, ...rest] = data.groups;
  if (!main) return null;
  const cur = main.currency;
  const f = (n: number, c = cur) => formatPesos(Math.max(0, n), { currency: c });
  const owing = data.accounts.filter((a) => !a.archived && a.liability && a.currency === cur && a.balance < 0);
  const sum = (kinds: string[]) => owing.filter((a) => kinds.includes(a.kind)).reduce((t, a) => t - a.balance, 0);
  // Only split cards from loan accounts when the split adds up to the headline (it won't when converted).
  const split = owing.reduce((t, a) => t - a.balance, 0) === main.owedParts.accounts;
  const cards = split ? sum(["credit_card"]) : main.owedParts.accounts;
  const loans = (split ? sum(["loan", "bnpl", "other"]) : 0) + main.owedParts.loans;
  const below = data.accounts.filter((a) => !a.archived && !a.liability && a.balance < 0);

  const tiles = [
    {
      label: "Your money",
      value: f(main.assets),
      note: main.owedToYou > 0 ? `Plus ${f(main.owedToYou)} people owe you` : "Cash, e-wallets and banks",
    },
    { label: split ? "Credit cards" : "Cards and loan accounts", value: f(cards), note: "Balance to pay" },
    { label: "Loans", value: f(loans), note: "Left to pay, incl. pay later" },
    { label: "Owed to people", value: f(main.owedParts.people), note: "Debts you're paying back" },
  ];

  return (
    <Card className="h-full gap-0 p-0">
      <div className="grid grid-cols-2">
        {tiles.map((t, k) => (
          <div
            key={t.label}
            className={cn("grid content-start gap-1 p-5", k % 2 === 1 && "border-l", k > 1 && "border-t")}
          >
            <p className="text-muted-foreground text-sm">{t.label}</p>
            <span
              className={cn(
                "truncate font-semibold tabular-nums tracking-tight",
                k === 0 ? "text-xl sm:text-2xl" : "text-lg sm:text-xl",
              )}
            >
              {t.value}
            </span>
            <p className="text-muted-foreground text-xs">{t.note}</p>
          </div>
        ))}
      </div>
      <div className="mt-auto grid gap-1 border-t px-5 py-3 text-muted-foreground text-xs">
        <div className="flex items-center justify-between gap-3">
          <p>
            You owe <span className="font-medium text-foreground">{f(main.owed)}</span> in total
            {main.paidDown > 0 && (
              <>
                , and paid down <span className="text-ok">{f(main.paidDown)}</span> in{" "}
                {monthName(ym, { year: !current })}
              </>
            )}
            .
          </p>
        </div>
        {data.display.missingRate && (
          <p className="text-warn">No {data.display.missingRate} rate yet, so totals are in pesos for now.</p>
        )}
        {rest.map((g) => (
          <p key={g.currency}>
            In {plural(g.currency)}: your money <span className="text-foreground">{f(g.assets, g.currency)}</span>
            {g.owed > 0 && (
              <>
                , you owe <span className="text-foreground">{f(g.owed, g.currency)}</span>
              </>
            )}
            .
          </p>
        ))}
        <TotalsPicker ws={ws} data={data} />
        {below.length > 0 && (
          <p className="text-warn">
            {below.map((a, k) => (
              <span key={a.id}>
                {k > 0 && (k === below.length - 1 ? " and " : ", ")}
                <button
                  type="button"
                  className="font-medium underline underline-offset-4"
                  onClick={() => onEditAccount?.(a)}
                >
                  {a.name}
                </button>
              </span>
            ))}{" "}
            {below.length === 1 ? "is" : "are"} below zero. Set the starting balance to what was really in it.
          </p>
        )}
      </div>
    </Card>
  );
}

/**
 * How totals are shown when you hold more than one currency. It lives in the overview card it changes: a quiet
 * line saying how totals are shown now, and "Change" opens the choices, each with a preview of what "Your money"
 * would read, so you can pick by the result instead of guessing. The card updates in place.
 */
export function TotalsPicker({ ws, data }: { ws: string; data: Overview }) {
  const save = useSavePrefs(ws);
  const rates = useRates(ws);
  const [open, setOpen] = useState(false);
  const used = [...new Set(["PHP", ...data.accounts.filter((a) => !a.archived).map((a) => a.currency)])];
  if (used.length < 2 && data.display.totals === "separate") return null;
  const value = data.display.totals === "separate" ? "separate" : data.display.currency;
  const codes = [...new Set([...used, data.display.currency])];

  // Pesos per unit of each currency: your own rate if set, otherwise the daily one.
  const rate = (c: string) => {
    if (c === "PHP") return 1;
    const r = rates.data?.find((x) => x.code === c);
    return r ? (r.mine ?? r.daily?.phpPerUnit ?? null) : null;
  };
  // "Your money" per currency, straight from the accounts.
  const held = new Map<string, number>();
  for (const a of data.accounts)
    if (!a.archived && !a.liability) held.set(a.currency, (held.get(a.currency) ?? 0) + a.balance);
  const inPesos = [...held].reduce<number | null>((t, [c, n]) => {
    const r = rate(c);
    return t === null || r === null ? null : t + n * r;
  }, 0);
  const fmt = (n: number, c: string) => formatPesos(Math.max(0, Math.round(n)), { currency: c });

  const options = [
    {
      value: "separate",
      label: "Each currency on its own",
      preview: [...held]
        .filter(([, n]) => n !== 0)
        .map(([c, n]) => fmt(n, c))
        .join(" and "),
      missing: false,
    },
    ...codes.map((c) => {
      const r = rate(c);
      return {
        value: c,
        label: `All in ${plural(c)}`,
        preview: inPesos !== null && r ? fmt(inPesos / r, c) : "",
        missing: !r,
      };
    }),
  ];

  const pick = (v: string) => {
    setOpen(false);
    if (v === value) return;
    save.mutate(v === "separate" ? { totals: "separate", currency: "PHP" } : { totals: "convert", currency: v }, {
      onSuccess: () => toast.success(v === "separate" ? "Totals shown per currency" : `Totals shown in ${plural(v)}`),
    });
  };

  return (
    <p className="flex flex-wrap items-center gap-x-1.5">
      <span>{value === "separate" ? "Totals are kept per currency." : `Totals are shown in ${plural(value)}.`}</span>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            className="rounded-sm font-medium text-foreground underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            Change
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-80 gap-1 p-1.5">
          <p className="px-2 pt-1 pb-1.5 text-muted-foreground text-xs">Show your totals</p>
          <div role="radiogroup" aria-label="Show your totals" className="grid gap-0.5">
            {options.map((o) => {
              const on = o.value === value;
              return (
                // biome-ignore lint/a11y/useSemanticElements: a styled option row with a preview line; role and aria-checked carry the radio semantics.
                <button
                  key={o.value}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  disabled={o.missing || save.isPending}
                  onClick={() => pick(o.value)}
                  className={cn(
                    "flex items-start gap-2.5 rounded-md px-2 py-2 text-left outline-none transition-colors hover:bg-muted focus-visible:bg-muted disabled:pointer-events-none disabled:opacity-50",
                    on && "bg-muted",
                  )}
                >
                  <span
                    className={cn(
                      "mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border",
                      on ? "border-foreground" : "border-input",
                    )}
                    aria-hidden
                  >
                    {on && <span className="size-2 rounded-full bg-foreground" />}
                  </span>
                  <span className="grid min-w-0 gap-0.5">
                    <span className="text-sm">{o.label}</span>
                    <span className="truncate text-muted-foreground text-xs tabular-nums">
                      {o.missing ? "Needs a rate first: set one under Accounts" : `Your money: ${o.preview || "—"}`}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
          <p className="px-2 pt-1.5 pb-1 text-muted-foreground text-xs">
            Converting uses today's exchange rates. Your accounts keep their own currency.
          </p>
        </PopoverContent>
      </Popover>
    </p>
  );
}

/** Rates for the currencies your accounts use: the daily one, or your own (needed for ones the feed lacks). */
export function RatesList({ ws }: { ws: string }) {
  const rates = useRates(ws);
  if (!rates.data?.length) return null;
  return (
    <section aria-label="Exchange rates" className="border-t">
      <div className="bg-muted/40 px-4 py-1.5 text-muted-foreground text-xs">Exchange rates</div>
      <ul className="divide-y">
        {rates.data.map((r) => (
          <RateRowView key={r.code} ws={ws} r={r} />
        ))}
      </ul>
      <p className="px-4 pt-1 pb-3 text-muted-foreground text-xs">
        Daily rates are the European Central Bank's reference rates, updated on working days.
      </p>
    </section>
  );
}

function RateRowView({ ws, r }: { ws: string; r: RateRow }) {
  const save = useSaveRate(ws);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const used = r.mine ?? r.daily?.phpPerUnit ?? null;
  const fmt = (n: number) => `₱${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
  const submit = () => {
    const n = Number(text.replace(/,/g, ""));
    if (!(n > 0) || n > 100000) return;
    save.mutate({ code: r.code, phpPerUnit: n }, { onSuccess: () => setEditing(false) });
  };
  return (
    <li className="grid gap-2 px-4 py-2.5">
      <div className="flex items-center gap-3">
        <span className="min-w-0 flex-1">
          <span className="block font-medium text-sm tabular-nums">
            1 {r.code} = {used ? fmt(used) : "no rate yet"}
          </span>
          <span className={cn("block text-xs", used ? "text-muted-foreground" : "text-warn")}>
            {r.mine
              ? `Your rate${r.daily ? `. Daily rate is ${fmt(r.daily.phpPerUnit)}` : ""}`
              : r.daily
                ? `Daily rate, ${r.daily.date}`
                : r.inFeed
                  ? "The daily rate hasn't loaded yet. Set your own to count it now."
                  : "No daily rate for this currency. Set your own to count it in totals."}
          </span>
        </span>
        {!editing && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setText(used ? String(Number(used.toFixed(4))) : "");
              setEditing(true);
            }}
          >
            {r.mine ? "Change" : "Set my rate"}
          </Button>
        )}
      </div>
      {editing && (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <Label htmlFor={`rate-${r.code}`} className="text-xs">
            Pesos for 1 {r.code}
          </Label>
          <Input
            id={`rate-${r.code}`}
            inputMode="decimal"
            className="h-8 w-28 tabular-nums"
            value={text}
            autoFocus
            onChange={(e) => setText(e.target.value)}
          />
          <Button size="sm" type="submit" disabled={save.isPending}>
            Save
          </Button>
          {r.mine && r.daily && (
            <Button
              size="sm"
              type="button"
              variant="ghost"
              disabled={save.isPending}
              onClick={() => save.mutate({ code: r.code, phpPerUnit: null }, { onSuccess: () => setEditing(false) })}
            >
              Use daily rate
            </Button>
          )}
          <Button size="sm" type="button" variant="ghost" onClick={() => setEditing(false)}>
            Cancel
          </Button>
        </form>
      )}
    </li>
  );
}
