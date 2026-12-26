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
 * Your money and what you owe, side by side and never netted. With accounts in more than one currency, each
 * currency gets its own pair unless the workspace chose to see everything in one currency.
 */
export function TotalsCard({
  data,
  ym,
  current,
  onEditAccount,
}: {
  data: Overview;
  ym: string;
  current: boolean;
  onEditAccount?: (a: Overview["accounts"][number]) => void;
}) {
  const many = data.groups.length > 1;
  // A cash or bank account below zero almost always means its starting balance was never set.
  const below = (cur: string) =>
    data.accounts.filter(
      (a) => !a.liability && !a.archived && a.balance < 0 && (data.groups.length === 1 || a.currency === cur),
    );
  return (
    <Card className="gap-0 p-0">
      {data.groups.map((g, i) => (
        <div
          key={g.currency}
          className={cn("grid", (i === 0 || g.owed > 0) && "sm:grid-cols-2 sm:divide-x", i > 0 && "border-t")}
        >
          <Side
            label={many ? `Your money in ${plural(g.currency)}` : "Your money"}
            big={i === 0}
            value={formatPesos(g.assets, { currency: g.currency })}
            tone={g.assets < 0 ? "warn" : undefined}
            extra={
              below(g.currency).length > 0 && (
                <p className="text-warn text-xs">
                  {g.assets < 0 && "Below zero because "}
                  {below(g.currency).map((a, k, all) => (
                    <span key={a.id}>
                      {k > 0 && (k === all.length - 1 ? " and " : ", ")}
                      <button
                        type="button"
                        className="font-medium underline underline-offset-4"
                        onClick={() => onEditAccount?.(a)}
                      >
                        {a.name}
                      </button>
                    </span>
                  ))}{" "}
                  {below(g.currency).length === 1 ? "shows" : "show"} less than zero. Set the starting balance to what
                  was really in it.
                </p>
              )
            }
            note={
              <>
                {i === 0 && "In cash, e-wallets and banks."}
                {g.owedToYou > 0 && ` People owe you ${formatPesos(g.owedToYou, { currency: g.currency })} more.`}
              </>
            }
          />
          {/* Another currency with nothing owed doesn't need an empty "You owe" box. */}
          {(i === 0 || g.owed > 0) && (
            <Side
              label={many ? `You owe in ${plural(g.currency)}` : "You owe"}
              big={i === 0}
              border
              value={formatPesos(Math.max(0, g.owed), { currency: g.currency })}
              note={<OwedNote g={g} />}
              extra={
                g.paidDown > 0 && (
                  <p className="text-ok text-xs">
                    You paid down {formatPesos(g.paidDown, { currency: g.currency })} in{" "}
                    {monthName(ym, { year: !current })}.
                  </p>
                )
              }
            />
          )}
        </div>
      ))}
      {data.noRate.length > 0 && data.display.totals === "convert" && (
        <p className="border-t px-5 py-3 text-warn text-xs">
          Not counted yet: {data.noRate.join(", ")} accounts. Add a rate for them under Exchange rates.
        </p>
      )}
    </Card>
  );
}

function Side({
  label,
  value,
  note,
  extra,
  big,
  border,
  tone,
}: {
  label: string;
  value: string;
  note: React.ReactNode;
  extra?: React.ReactNode;
  big: boolean;
  border?: boolean;
  tone?: "warn";
}) {
  return (
    <div className={cn("grid content-start gap-2 p-5", border && "border-t sm:border-t-0")}>
      <p className="text-muted-foreground text-sm">{label}</p>
      <span
        className={cn("font-semibold tabular-nums tracking-tight", big ? "text-3xl" : "text-2xl", tone && "text-warn")}
      >
        {value}
      </span>
      <p className="text-muted-foreground text-xs empty:hidden">{note}</p>
      {extra}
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
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-muted-foreground">Show totals</span>
      <Select
        value={value}
        onValueChange={(v) =>
          save.mutate(v === "separate" ? { totals: "separate", currency: "PHP" } : { totals: "convert", currency: v })
        }
      >
        <SelectTrigger size="sm" className="w-auto min-w-48" aria-label="Show totals">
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
      {data.display.missingRate && (
        <span className="text-warn text-xs">
          No {data.display.missingRate} rate yet, so totals are in pesos for now.
        </span>
      )}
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
