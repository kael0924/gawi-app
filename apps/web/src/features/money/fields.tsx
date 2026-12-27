"use client";
import { currencySymbol, formatPesos } from "@gawi/validation";
import type { ReactNode } from "react";
import { Combobox } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Account } from "./api";
import { ACCOUNT_GROUPS, logoFor, Monogram } from "./display";

export const NONE = "__none";
/** 123450 → "1,234.50" for prefilling a peso field. */
/** An amount as a field's text, without its symbol (the field shows that): pesos unless a currency is given. */
export const pesoText = (c: number, currency = "PHP") =>
  formatPesos(Math.abs(c), { currency }).replace(currencySymbol(currency).trim(), "").trim();

export function Field({
  id,
  label,
  help,
  children,
}: {
  id: string;
  label: string;
  help?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {help && <p className="text-muted-foreground text-xs">{help}</p>}
    </div>
  );
}

/** "1234567.5" → "1,234,567.5": digits grouped with commas, one dot, at most 2 decimals, an optional leading minus. */
export function groupDigits(raw: string): string {
  const neg = /^\s*[-\u2212]/.test(raw);
  const clean = raw.replace(/[^\d.]/g, "");
  const dot = clean.indexOf(".");
  const whole = (dot < 0 ? clean : clean.slice(0, dot)).replace(/^0+(?=\d)/, "");
  const frac =
    dot < 0
      ? null
      : clean
          .slice(dot + 1)
          .replace(/\./g, "")
          .slice(0, 2);
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${neg ? "-" : ""}${grouped}${frac === null ? "" : `.${frac}`}`;
}

/**
 * A money field that adds thousands commas as you type (1,000 / 1,000,000) and keeps the cursor where it was.
 * The value stays a string; parsePesos reads it with or without commas.
 */
export function AmountInput({
  value,
  onValueChange,
  ...props
}: Omit<React.ComponentProps<typeof Input>, "value" | "onChange"> & {
  value: string;
  onValueChange: (v: string) => void;
}) {
  return (
    <Input
      {...props}
      inputMode="decimal"
      value={value}
      onChange={(e) => {
        const el = e.target;
        const caret = el.selectionStart ?? el.value.length;
        // Count digits, dots and minus before the cursor; put the cursor back after the same count.
        const keep = el.value.slice(0, caret).replace(/[^\d.\-\u2212]/g, "").length;
        const next = groupDigits(el.value);
        onValueChange(next);
        requestAnimationFrame(() => {
          if (document.activeElement !== el) return;
          let seen = 0;
          let pos = 0;
          while (pos < next.length && seen < keep) {
            if (/[\d.-]/.test(next[pos]!)) seen++;
            pos++;
          }
          el.setSelectionRange(pos, pos);
        });
      }}
    />
  );
}

export function PesoInput({
  id,
  value,
  onChange,
  autoFocus,
  currency = "PHP",
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  autoFocus?: boolean;
  /** Pesos unless given: the symbol in front follows it (US$, S$). */
  currency?: string;
}) {
  const sym = currencySymbol(currency).trim();
  return (
    <div className="relative">
      <span className="-translate-y-1/2 pointer-events-none absolute top-1/2 left-3 text-muted-foreground text-sm">
        {sym}
      </span>
      <AmountInput
        id={id}
        autoFocus={autoFocus}
        placeholder="0.00"
        className="tabular-nums"
        style={{ paddingLeft: `${0.75 + sym.length * 0.55 + 0.4}rem` }}
        value={value}
        onValueChange={onChange}
      />
    </div>
  );
}

export function AccountSelect({
  id,
  accounts,
  value,
  onChange,
  optional,
  noneLabel = "None",
}: {
  id: string;
  accounts: Account[];
  value: string;
  onChange: (v: string) => void;
  optional?: boolean;
  noneLabel?: string;
}) {
  return (
    <Combobox
      id={id}
      value={value || (optional ? NONE : "")}
      onChange={(v) => onChange(v === NONE ? "" : v)}
      placeholder="Pick an account"
      searchPlaceholder="Search accounts"
      groups={[
        ...(optional ? [{ options: [{ value: NONE, label: noneLabel }] }] : []),
        ...ACCOUNT_GROUPS.map((g) => ({
          label: g.label,
          options: accounts
            .filter((a) => (g.kinds as readonly string[]).includes(a.kind) && (!a.archived || a.id === value))
            .map((a) => ({
              value: a.id,
              label: a.name,
              hint: a.liability ? "you owe" : undefined,
              keywords: [a.institution?.name ?? ""],
              icon: (
                <Monogram
                  cash={a.kind === "cash"}
                  text={a.institution?.short ?? a.name.slice(0, 2).toUpperCase()}
                  logo={logoFor(a.institution?.id, a.name)}
                  className="size-5 text-[8.5px]"
                />
              ),
            })),
        })),
      ]}
    />
  );
}

export function FormError({ error }: { error: string }) {
  return error ? (
    <p role="alert" className="text-destructive text-sm">
      {error}
    </p>
  ) : null;
}
