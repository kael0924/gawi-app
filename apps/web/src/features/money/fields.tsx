"use client";
import { formatPesos } from "@gawi/validation";
import type { ReactNode } from "react";
import { Combobox } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Account } from "./api";
import { ACCOUNT_GROUPS, logoFor, Monogram } from "./display";

export const NONE = "__none";
/** 123450 → "1,234.50" for prefilling a peso field. */
export const pesoText = (c: number) => formatPesos(Math.abs(c)).replace("₱", "");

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

export function PesoInput({
  id,
  value,
  onChange,
  autoFocus,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  autoFocus?: boolean;
}) {
  return (
    <div className="relative">
      <span className="-translate-y-1/2 pointer-events-none absolute top-1/2 left-3 text-muted-foreground text-sm">
        ₱
      </span>
      <Input
        id={id}
        autoFocus={autoFocus}
        inputMode="decimal"
        placeholder="0.00"
        className="pl-7 tabular-nums"
        value={value}
        onChange={(e) => onChange(e.target.value)}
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
