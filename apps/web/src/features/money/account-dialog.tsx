"use client";
import {
  ACCOUNT_KIND_LABEL,
  ACCOUNT_KINDS,
  type AccountInput,
  CURRENCIES,
  currencySymbol,
  formatPesos,
  isLiability,
  parsePesos,
} from "@gawi/validation";
import { Check, ChevronsUpDown } from "lucide-react";
import { useEffect, useState } from "react";
import { ResponsiveDialog } from "@/components/common/responsive-dialog";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { type Account, useCreateAccount, useInstitutions, useUpdateAccount } from "./api";
import { Monogram } from "./display";

const TYPE_LABEL: Record<string, string> = {
  ewallet: "E-wallets",
  digital: "Digital banks",
  bank: "Banks",
  bnpl: "Buy now, pay later",
  lending: "Lending apps",
  gov: "Government",
};
const SUGGEST: Record<string, (typeof ACCOUNT_KINDS)[number]> = {
  ewallet: "ewallet",
  digital: "bank",
  bank: "bank",
  bnpl: "bnpl",
  lending: "loan",
  gov: "loan",
};

type Inst = { id: string | null; name: string; short: string };

function InstitutionPicker({
  ws,
  value,
  onChange,
}: {
  ws: string;
  value: Inst | null;
  onChange: (i: Inst | null, type?: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const list = useInstitutions(ws).data ?? [];
  const groups = Object.keys(TYPE_LABEL).map((t) => ({ t, items: list.filter((i) => i.type === t) }));
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id="acct-inst"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className="w-full justify-between font-normal"
        >
          <span className={cn("flex min-w-0 items-center gap-2 truncate", !value && "text-muted-foreground")}>
            {value ? (
              <>
                <Monogram text={value.short} logo={value.id} className="size-5 text-[8.5px]" />
                {value.name}
              </>
            ) : (
              "Search banks and e-wallets"
            )}
          </span>
          <ChevronsUpDown className="size-4 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-(--radix-popover-trigger-width) p-0" align="start">
        <Command
          filter={(v, search, keywords) =>
            [v, ...(keywords ?? [])].some((s) => s.toLowerCase().includes(search.toLowerCase())) ? 1 : 0
          }
        >
          <CommandInput placeholder="GCash, BDO, Maya…" value={q} onValueChange={setQ} />
          <CommandList>
            <CommandEmpty>No match. Use “{q}” below.</CommandEmpty>
            {groups.map(
              (g) =>
                g.items.length > 0 && (
                  <CommandGroup key={g.t} heading={TYPE_LABEL[g.t]}>
                    {g.items.map((i) => (
                      <CommandItem
                        key={i.id}
                        value={i.name}
                        keywords={[i.short, ...i.aliases]}
                        onSelect={() => {
                          onChange({ id: i.id, name: i.name, short: i.short }, i.type);
                          setOpen(false);
                        }}
                      >
                        <Monogram text={i.short} logo={i.id} className="size-5 text-[8.5px]" />
                        {i.name}
                        <Check className={cn("ml-auto size-4", value?.id === i.id ? "opacity-100" : "opacity-0")} />
                      </CommandItem>
                    ))}
                  </CommandGroup>
                ),
            )}
            {q.trim() && (
              <CommandGroup heading="Not listed">
                <CommandItem
                  value={`other:${q}`}
                  keywords={[q]}
                  onSelect={() => {
                    onChange({ id: null, name: q.trim(), short: q.trim().slice(0, 2).toUpperCase() });
                    setOpen(false);
                  }}
                >
                  Use “{q.trim()}”
                </CommandItem>
              </CommandGroup>
            )}
            {value && (
              <CommandGroup>
                <CommandItem
                  value="__none"
                  onSelect={() => {
                    onChange(null);
                    setOpen(false);
                  }}
                >
                  No institution
                </CommandItem>
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

export function AccountDialog({
  ws,
  shared,
  account,
  open,
  onOpenChange,
  onCreated,
}: {
  ws: string;
  shared: boolean;
  account?: Account | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  /** Called with a newly added account, so a loan can be followed by its monthly payments. */
  onCreated?: (a: { id: string; name: string; kind: string }) => void;
}) {
  const create = useCreateAccount(ws);
  const update = useUpdateAccount(ws);
  const [kind, setKind] = useState<(typeof ACCOUNT_KINDS)[number]>("ewallet");
  const [inst, setInst] = useState<Inst | null>(null);
  const [name, setName] = useState("");
  const [nameTouched, setNameTouched] = useState(false);
  const [balance, setBalance] = useState("");
  const [currency, setCurrency] = useState("PHP");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setKind((account?.kind as (typeof ACCOUNT_KINDS)[number]) ?? "ewallet");
    setInst(account?.institution ?? null);
    setName(account?.name ?? "");
    setNameTouched(!!account);
    setCurrency(account?.currency ?? "PHP");
    setBalance(account ? formatPesos(Math.abs(account.openingBalance)).replace(/^[^\d]+/, "") : "");
    setError("");
  }, [open, account]);

  const owe = isLiability(kind);
  const submit = async () => {
    const amount = balance.trim() === "" ? 0 : parsePesos(balance.replace(/^-|^\u2212/, ""));
    if (!name.trim()) return setError("Name the account");
    if (amount === null) return setError("Enter the balance like 1,250.00");
    const negative = !owe && /^[-\u2212]/.test(balance.trim());
    const json = {
      name: name.trim(),
      kind,
      institutionId: inst?.id ?? null,
      institutionOther: inst && !inst.id ? inst.name : null,
      openingBalance: negative ? -amount : amount,
      currency: currency as AccountInput["currency"],
    };
    if (account) await update.mutateAsync({ id: account.id, ...json });
    else onCreated?.(await create.mutateAsync(json));
    onOpenChange(false);
  };

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={account ? "Edit account" : "Add account"}
      description={shared ? "Everyone in this workspace can see this account." : "Only you can see this account."}
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={create.isPending || update.isPending}>
            {account ? "Save" : "Add account"}
          </Button>
        </>
      }
    >
      <form
        className="grid gap-4 pb-1"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className="grid gap-2">
          <Label htmlFor="acct-inst">Institution</Label>
          <InstitutionPicker
            ws={ws}
            value={inst}
            onChange={(i, type) => {
              setInst(i);
              if (type && SUGGEST[type] && !account) setKind(SUGGEST[type]);
              if (i && !nameTouched) setName(i.name);
            }}
          />
          <p className="text-muted-foreground text-xs">Labels only. Gawi never connects to your bank.</p>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="acct-kind">Type</Label>
            <Select value={kind} onValueChange={(v) => setKind(v as typeof kind)}>
              <SelectTrigger id="acct-kind" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ACCOUNT_KINDS.map((k) => (
                  <SelectItem key={k} value={k}>
                    {ACCOUNT_KIND_LABEL[k]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="acct-name">Account name</Label>
            <Input
              id="acct-name"
              value={name}
              maxLength={60}
              placeholder="For example, BDO Payroll"
              onChange={(e) => {
                setName(e.target.value);
                setNameTouched(true);
                setError("");
              }}
            />
          </div>
        </div>
        <div className="grid gap-2 sm:grid-cols-[10rem_1fr]">
          <div className="grid content-start gap-2">
            <Label htmlFor="acct-cur">Currency</Label>
            <Select value={currency} onValueChange={setCurrency}>
              <SelectTrigger id="acct-cur" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CURRENCIES.map((c) => (
                  <SelectItem key={c.code} value={c.code}>
                    {c.code} · {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid content-start gap-2">
            <Label htmlFor="acct-bal">{owe ? "What you owe today" : "Balance today"}</Label>
            <div className="relative">
              <span className="-translate-y-1/2 pointer-events-none absolute top-1/2 left-3 text-muted-foreground text-sm">
                {currencySymbol(currency).trim()}
              </span>
              <Input
                id="acct-bal"
                inputMode="decimal"
                style={{ paddingLeft: `${0.75 + currencySymbol(currency).trim().length * 0.55 + 0.4}rem` }}
                className="tabular-nums"
                placeholder="0.00"
                value={balance}
                onChange={(e) => {
                  setBalance(e.target.value);
                  setError("");
                }}
              />
            </div>
            <p className="text-muted-foreground text-xs">
              {owe
                ? "Enter it as a positive number. It is added to what you owe, never subtracted from your money."
                : `Leave empty to start at ${formatPesos(0, { currency })}.`}
            </p>
          </div>
        </div>
        {error && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}
        <button type="submit" hidden />
      </form>
    </ResponsiveDialog>
  );
}
