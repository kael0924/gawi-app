"use client";
import { CURRENCIES, formatPesos } from "@gawi/validation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { type Overview, type RateRow, useRates, useSavePrefs, useSaveRate } from "./api";
import { monthName } from "./display";

type Group = Overview["groups"][number];
/** "Philippine pesos", "US dollars". */
const plural = (code: string) => {
  const n = CURRENCIES.find((c) => c.code === code)?.name ?? code;
  return n === code ? n : `${n}s`;
};

/**
 * Balances: your money and what you owe in two separate columns, never netted. The main currency is the big
 * number; other currencies are listed under it in the same column, so money and debts never mix.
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
  const f = (n: number, c: string) => formatPesos(n, { currency: c });
  // A cash or bank account below zero almost always means its starting balance was never set.
  const below = data.accounts.filter((a) => !a.liability && !a.archived && a.balance < 0);
  const paid = data.groups.filter((g) => g.paidDown > 0);
  const month = monthName(ym, { year: !current });
  const footer = below.length > 0 || paid.length > 0 || !!data.display.missingRate;

  return (
    <Card className="h-full gap-0 p-0">
      <div className="flex min-h-12 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b px-5 py-2.5">
        <h2 className="font-medium text-sm">Balances</h2>
        <TotalsPicker ws={ws} data={data} />
      </div>
      <div className="grid flex-1 sm:grid-cols-2 sm:divide-x">
        <Column
          label="Your money"
          value={f(main.assets, main.currency)}
          warn={main.assets < 0}
          others={rest.map((g) => ({ currency: g.currency, value: f(g.assets, g.currency), warn: g.assets < 0 }))}
          note={
            <>
              In cash, e-wallets and banks.
              {main.owedToYou > 0 && ` People owe you ${f(main.owedToYou, main.currency)} more.`}
            </>
          }
        />
        <Column
          label="You owe"
          border
          value={f(Math.max(0, main.owed), main.currency)}
          others={rest.filter((g) => g.owed > 0).map((g) => ({ currency: g.currency, value: f(g.owed, g.currency) }))}
          note={<OwedNote g={main} />}
        />
      </div>
      {footer && (
        <div className="grid gap-1.5 border-t bg-muted/30 px-5 py-3 text-xs">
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
          {paid.map((g) => (
            <p key={g.currency} className="text-ok">
              You paid down {f(g.paidDown, g.currency)} of what you owe in {month}.
            </p>
          ))}
          {data.display.missingRate && (
            <p className="text-warn">No {data.display.missingRate} rate yet, so totals are in pesos for now.</p>
          )}
        </div>
      )}
    </Card>
  );
}

function Column({
  label,
  value,
  warn,
  others,
  note,
  border,
}: {
  label: string;
  value: string;
  warn?: boolean;
  others: { currency: string; value: string; warn?: boolean }[];
  note: React.ReactNode;
  border?: boolean;
}) {
  return (
    <div className={cn("flex flex-col gap-2 p-5", border && "border-t sm:border-t-0")}>
      <p className="text-muted-foreground text-sm">{label}</p>
      <span className={cn("font-semibold text-3xl tabular-nums tracking-tight", warn && "text-warn")}>{value}</span>
      <p className="text-muted-foreground text-xs empty:hidden">{note}</p>
      {others.length > 0 && (
        <ul className="mt-auto grid gap-1.5 border-t pt-3 text-sm">
          {others.map((o) => (
            <li key={o.currency} className="flex items-baseline justify-between gap-3">
              <span className="text-muted-foreground">{plural(o.currency)}</span>
              <span className={cn("font-medium tabular-nums", o.warn && "text-warn")}>{o.value}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function OwedNote({ g }: { g: Group }) {
  const f = (n: number) => formatPesos(n, { currency: g.currency });
  const parts = [
    g.owedParts.accounts > 0 && `${f(g.owedParts.accounts)} on cards and loan accounts`,
    g.owedParts.loans > 0 && `${f(g.owedParts.loans)} in loan plans`,
    g.owedParts.people > 0 && `${f(g.owedParts.people)} to people`,
  ].filter(Boolean);
  if (g.owed <= 0) return <>Nothing owed. Nice.</>;
  return parts.length > 1 ? <>{parts.join(", ")}.</> : null;
}

/** Shown once you have accounts in more than one currency (or chose a currency other than pesos). */
export function TotalsPicker({ ws, data }: { ws: string; data: Overview }) {
  const save = useSavePrefs(ws);
  const used = [...new Set(["PHP", ...data.accounts.map((a) => a.currency)])];
  if (used.length < 2 && data.display.totals === "separate") return null;
  const value = data.display.totals === "separate" ? "separate" : data.display.currency;
  const codes = [...new Set([...used, data.display.currency])];
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="text-muted-foreground text-xs">Show</span>
      <Select
        value={value}
        onValueChange={(v) =>
          save.mutate(v === "separate" ? { totals: "separate", currency: "PHP" } : { totals: "convert", currency: v })
        }
      >
        <SelectTrigger size="sm" className="h-8 w-auto" aria-label="Show totals">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="separate">Each currency on its own</SelectItem>
          {codes.map((c) => (
            <SelectItem key={c} value={c}>
              All in {plural(c)} ({c})
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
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
