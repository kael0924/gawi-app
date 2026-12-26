"use client";
import { CURRENCIES, formatPesos } from "@gawi/validation";
import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
          <TotalsPicker ws={ws} data={data} />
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
 * How totals are shown when you have more than one currency: a quiet view option in the card's footer, a menu
 * like "Sort" elsewhere, not a form field. Only appears once there's a choice to make.
 */
export function TotalsPicker({ ws, data }: { ws: string; data: Overview }) {
  const save = useSavePrefs(ws);
  const used = [...new Set(["PHP", ...data.accounts.map((a) => a.currency)])];
  if (used.length < 2 && data.display.totals === "separate") return null;
  const value = data.display.totals === "separate" ? "separate" : data.display.currency;
  const codes = [...new Set([...used, data.display.currency])];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="-my-1 -mr-2 h-7 gap-1 px-2 text-muted-foreground text-xs">
          {value === "separate" ? "By currency" : `All in ${value}`}
          <ChevronDown className="size-3.5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="text-muted-foreground text-xs">Show totals</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={value}
          onValueChange={(v) =>
            save.mutate(v === "separate" ? { totals: "separate", currency: "PHP" } : { totals: "convert", currency: v })
          }
        >
          <DropdownMenuRadioItem value="separate">Each currency on its own</DropdownMenuRadioItem>
          {codes.map((c) => (
            <DropdownMenuRadioItem key={c} value={c}>
              All in {plural(c)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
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
