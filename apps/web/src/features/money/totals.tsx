"use client";
import { CURRENCIES, formatPesos } from "@gawi/validation";
import { TrendingDown, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { type Overview, type RateRow, useRates, useSavePrefs, useSaveRate } from "./api";
import { ACCOUNT_GROUPS, monthName } from "./display";

type Group = Overview["groups"][number];
/** "Philippine pesos", "US dollars". */
const plural = (code: string) => {
  const n = CURRENCIES.find((c) => c.code === code)?.name ?? code;
  return n === code ? n : `${n}s`;
};

type Row = { label: string; value: number; currency: string; warn?: boolean };

/**
 * Balances: what you have and what you owe, side by side and never netted. A bar shows the two against each
 * other, and each side is itemised underneath, so the totals explain themselves without sentences.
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
  const f = (n: number, c = cur) => formatPesos(n, { currency: c });
  const live = data.accounts.filter((a) => !a.archived);

  // What you have, by kind of account. Only itemised when the parts add up to the headline (not converted).
  const mine = live.filter((a) => !a.liability && a.currency === cur);
  const haveRows: Row[] = ACCOUNT_GROUPS.filter((g) => g.label !== "Credit and loans")
    .map((g) => {
      const v = mine.filter((a) => (g.kinds as readonly string[]).includes(a.kind)).reduce((s, a) => s + a.balance, 0);
      return { label: g.label, value: v, currency: cur, warn: v < 0 };
    })
    .filter((r) => r.value !== 0);
  const itemised = haveRows.reduce((s, r) => s + r.value, 0) === main.assets;
  if (main.owedToYou > 0) haveRows.push({ label: "Owed to you", value: main.owedToYou, currency: cur });
  const haveOther: Row[] = rest.map((g) => ({
    label: plural(g.currency),
    value: g.assets,
    currency: g.currency,
    warn: g.assets < 0,
  }));

  const owed = Math.max(0, main.owed);
  const oweRows: Row[] = [
    { label: "Cards and loans", value: main.owedParts.accounts, currency: cur },
    { label: "Loan plans", value: main.owedParts.loans, currency: cur },
    { label: "People", value: main.owedParts.people, currency: cur },
  ].filter((r) => r.value > 0);
  const oweOther: Row[] = rest
    .filter((g) => g.owed > 0)
    .map((g) => ({ label: plural(g.currency), value: g.owed, currency: g.currency }));

  // The bar compares the two sides; a side below zero counts as nothing there.
  const have = Math.max(0, main.assets);
  const total = have + owed;
  const share = have > 0 ? Math.round((owed / have) * 100) : null;

  const below = live.filter((a) => !a.liability && a.balance < 0);
  const paid = data.groups.filter((g) => g.paidDown > 0);
  const month = monthName(ym, { year: !current });

  return (
    <Card className="h-full gap-0 p-0">
      <div className="flex min-h-12 flex-wrap items-center justify-between gap-x-3 gap-y-2 px-5 pt-4">
        <h2 className="font-medium text-sm">Balances</h2>
        <TotalsPicker ws={ws} data={data} />
      </div>

      <div className="grid grid-cols-2 gap-4 px-5 pt-3">
        <Figure label="You have" dot="bg-ok" value={f(main.assets)} warn={main.assets < 0} />
        <Figure label="You owe" dot="bg-warn" value={f(owed)} align="end" />
      </div>

      <div className="px-5 pt-3">
        <div
          className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-muted"
          role="img"
          aria-label={`You have ${f(have)} and owe ${f(owed)}`}
        >
          {total > 0 && (
            <>
              {have > 0 && <span className="h-full rounded-full bg-ok" style={{ flexGrow: have }} />}
              {owed > 0 && <span className="h-full min-w-1 rounded-full bg-warn" style={{ flexGrow: owed }} />}
            </>
          )}
        </div>
        <p className="mt-2 text-muted-foreground text-xs">
          {owed === 0
            ? "You don't owe anything."
            : share === null
              ? "Add your starting balances to compare."
              : share <= 100
                ? `What you owe is ${share}% of what you have.`
                : `You owe more than you have, by ${f(owed - have)}.`}
        </p>
      </div>

      <div className="mt-4 grid flex-1 gap-x-6 gap-y-4 border-t px-5 py-4 sm:grid-cols-2">
        <Breakdown
          title="Money"
          rows={itemised ? haveRows : haveRows.filter((r) => r.label === "Owed to you")}
          other={haveOther}
          f={f}
        />
        <Breakdown
          title="Debts"
          rows={oweRows}
          other={oweOther}
          f={f}
          empty={owed === 0 && !oweOther.length ? "Nothing owed." : undefined}
        />
      </div>

      {(below.length > 0 || paid.length > 0 || data.display.missingRate) && (
        <ul className="grid gap-2 border-t px-5 py-3 text-xs">
          {below.length > 0 && (
            <li className="flex gap-2">
              <TriangleAlert className="mt-px size-3.5 shrink-0 text-warn" aria-hidden />
              <span>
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
                <span className="text-muted-foreground">
                  {below.length === 1 ? "is" : "are"} below zero. Set the starting balance to what was really in it.
                </span>
              </span>
            </li>
          )}
          {paid.map((g) => (
            <li key={g.currency} className="flex gap-2">
              <TrendingDown className="mt-px size-3.5 shrink-0 text-ok" aria-hidden />
              <span className="text-muted-foreground">
                Paid down <span className="font-medium text-foreground">{f(g.paidDown, g.currency)}</span> of debt in{" "}
                {month}.
              </span>
            </li>
          ))}
          {data.display.missingRate && (
            <li className="flex gap-2">
              <TriangleAlert className="mt-px size-3.5 shrink-0 text-warn" aria-hidden />
              <span className="text-muted-foreground">
                No {data.display.missingRate} rate yet, so totals are in pesos for now.
              </span>
            </li>
          )}
        </ul>
      )}
    </Card>
  );
}

function Figure({
  label,
  dot,
  value,
  warn,
  align,
}: {
  label: string;
  dot: string;
  value: string;
  warn?: boolean;
  align?: "end";
}) {
  return (
    <div className={cn("grid min-w-0 gap-1", align === "end" && "justify-items-end text-right")}>
      <p className="inline-flex items-center gap-1.5 text-muted-foreground text-sm">
        <span className={cn("size-2 rounded-full", dot)} aria-hidden />
        {label}
      </p>
      <span
        className={cn(
          "truncate font-semibold text-[clamp(1.25rem,2.6vw,1.875rem)] tabular-nums tracking-tight",
          warn && "text-warn",
        )}
      >
        {value}
      </span>
    </div>
  );
}

function Breakdown({
  title,
  rows,
  other,
  f,
  empty,
}: {
  title: string;
  rows: Row[];
  other: Row[];
  f: (n: number, c?: string) => string;
  empty?: string;
}) {
  if (!rows.length && !other.length && !empty) return <div />;
  return (
    <div className="grid min-w-0 content-start gap-2">
      <p className="font-medium text-muted-foreground text-xs">{title}</p>
      <ul className="grid gap-1.5 text-sm">
        {rows.map((r) => (
          <li key={r.label} className="flex items-baseline justify-between gap-3">
            <span className="truncate">{r.label}</span>
            <span className={cn("shrink-0 tabular-nums", r.warn && "text-warn")}>{f(r.value, r.currency)}</span>
          </li>
        ))}
        {other.map((r) => (
          <li key={r.label} className="flex items-baseline justify-between gap-3">
            <span className="truncate text-muted-foreground">In {r.label}</span>
            <span className={cn("shrink-0 tabular-nums", r.warn && "text-warn")}>{f(r.value, r.currency)}</span>
          </li>
        ))}
        {empty && <li className="text-muted-foreground">{empty}</li>}
      </ul>
    </div>
  );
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
