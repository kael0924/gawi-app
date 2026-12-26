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

/** "Philippine pesos", "US dollars". */
const plural = (code: string) => {
  const n = CURRENCIES.find((c) => c.code === code)?.name ?? code;
  return n === code ? n : `${n}s`;
};

/** Squares in the balance strip: the habit-grid motif, one row. */
const CELLS = 24;

/**
 * Balances in Gawi's own language: what you have and what you owe as two plain numbers, never netted, and one
 * strip of habit-grid squares showing the two against each other. Details live in the Accounts card below.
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
  const f = (n: number, c = main.currency) => formatPesos(n, { currency: c });
  const have = Math.max(0, main.assets);
  const owed = Math.max(0, main.owed);
  const total = have + owed;
  // Each side gets its share of squares; anything owed shows at least one.
  const owedCells = total === 0 ? 0 : Math.min(CELLS, Math.max(owed > 0 ? 1 : 0, Math.round((owed / total) * CELLS)));
  const haveCells = total === 0 ? 0 : CELLS - owedCells;
  const below = data.accounts.filter((a) => !a.archived && !a.liability && a.balance < 0);
  const others = rest.filter((g) => g.assets !== 0 || g.owed > 0);

  return (
    <Card className="h-full gap-5 p-5">
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 className="font-medium text-sm">Balances</h2>
        <TotalsPicker ws={ws} data={data} />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <Figure label="You have" cell="bg-[var(--cell-2)]" value={f(main.assets)} warn={main.assets < 0} />
        <Figure label="You owe" cell="bg-warn" value={f(owed)} end />
      </div>

      <div
        className="grid gap-[3px]"
        style={{ gridTemplateColumns: `repeat(${CELLS}, minmax(0, 1fr))` }}
        role="img"
        aria-label={`You have ${f(have)} and owe ${f(owed)}`}
      >
        {Array.from({ length: CELLS }, (_, k) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed squares
            key={k}
            className={cn(
              "aspect-square rounded-[2px] motion-safe:animate-[gi-pop_380ms_ease-out_both]",
              k < haveCells ? "bg-[var(--cell-2)]" : k < haveCells + owedCells ? "bg-warn" : "bg-[var(--cell-0)]",
            )}
            style={{ animationDelay: `${k * 18}ms` }}
          />
        ))}
      </div>

      <div className="mt-auto grid gap-1.5 text-muted-foreground text-xs">
        {others.map((g) => (
          <p key={g.currency}>
            In {plural(g.currency)}: you have <span className="text-foreground">{f(g.assets, g.currency)}</span>
            {g.owed > 0 && (
              <>
                , you owe <span className="text-foreground">{f(g.owed, g.currency)}</span>
              </>
            )}
            .
          </p>
        ))}
        {data.groups
          .filter((g) => g.paidDown > 0)
          .map((g) => (
            <p key={`p-${g.currency}`}>
              Paid down <span className="text-ok">{f(g.paidDown, g.currency)}</span> in{" "}
              {monthName(ym, { year: !current })}.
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
            {below.length === 1 ? "is" : "are"} below zero. Set its starting balance.
          </p>
        )}
        {data.display.missingRate && (
          <p className="text-warn">No {data.display.missingRate} rate yet, so totals are in pesos for now.</p>
        )}
      </div>
    </Card>
  );
}

function Figure({
  label,
  cell,
  value,
  warn,
  end,
}: {
  label: string;
  cell: string;
  value: string;
  warn?: boolean;
  end?: boolean;
}) {
  return (
    <div className={cn("grid min-w-0 gap-1", end && "justify-items-end text-right")}>
      <p className="inline-flex items-center gap-1.5 text-muted-foreground text-sm">
        <span className={cn("size-2.5 rounded-[2px]", cell)} aria-hidden />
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
