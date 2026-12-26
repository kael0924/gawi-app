"use client";
// Date and time fields that look and behave the same in every browser, in place of the native pickers (which
// differ per browser and show "mm/dd/yyyy" placeholders). Values stay plain strings: "YYYY-MM-DD" and "HH:MM".
import { Command as CommandPrimitive } from "cmdk";
import { ChevronDown, X } from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";
import { GawiIcon } from "@/components/brand/gawi-icon";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Command, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

/** "2026-12-26" ↔ a local Date at midnight (no timezone shift either way). */
export const toDate = (s: string) => {
  const [y, m, d] = s.split("-").map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
};
export const fromDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const isDay = (s: string | null | undefined): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
const todayStr = () => fromDate(new Date());

/** Shared look: matches <Input>, so a date field sits in a form like any other field. */
const FIELD =
  "flex h-8 w-full min-w-0 items-center gap-2 rounded-lg border border-input bg-transparent px-2.5 text-left text-base outline-none transition-colors hover:bg-accent/50 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive data-[state=open]:border-ring md:text-sm dark:bg-input/30";

function Clear({ onClear, label }: { onClear: () => void; label: string }) {
  return (
    // A sibling of the trigger, not inside it, so clearing never opens the picker.
    <button
      type="button"
      onClick={onClear}
      aria-label={label}
      className="-translate-y-1/2 absolute top-1/2 right-1.5 grid size-5 place-items-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
    >
      <X className="size-3.5" />
    </button>
  );
}

function FieldShell({ children, clear }: { children: ReactNode; clear?: ReactNode }) {
  return (
    <div className="relative w-full min-w-0">
      {children}
      {clear}
    </div>
  );
}

export function DateField({
  id,
  value,
  onChange,
  min,
  max,
  placeholder = "Pick a date",
  clearable = false,
  disabled,
  className,
  "aria-label": ariaLabel,
  "aria-invalid": ariaInvalid,
}: {
  id?: string;
  value: string | null | undefined;
  /** Gets "YYYY-MM-DD", or "" when cleared. */
  onChange: (value: string) => void;
  min?: string;
  max?: string;
  placeholder?: string;
  /** Show an x to empty the field (for optional dates). */
  clearable?: boolean;
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
  "aria-invalid"?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const selected = isDay(value) ? toDate(value) : undefined;
  const today = todayStr();
  const lo = isDay(min) ? min : undefined;
  const hi = isDay(max) ? max : undefined;
  const todayAllowed = (!lo || today >= lo) && (!hi || today <= hi);
  const pick = (v: string) => {
    onChange(v);
    setOpen(false);
  };
  const label = selected
    ? selected.toLocaleDateString("en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
        year: selected.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
      })
    : null;
  return (
    <FieldShell
      clear={clearable && selected && !disabled ? <Clear onClear={() => onChange("")} label="Clear date" /> : undefined}
    >
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            id={id}
            type="button"
            disabled={disabled}
            aria-label={ariaLabel ? `${ariaLabel}${label ? `: ${label}` : ""}` : undefined}
            aria-invalid={ariaInvalid}
            className={cn(FIELD, clearable && selected && "pr-8", className)}
          >
            <GawiIcon name="calendar" className="text-muted-foreground" />
            <span className={cn("flex-1 truncate", !label && "text-muted-foreground")}>{label ?? placeholder}</span>
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" collisionPadding={12} className="w-auto p-0">
          <Calendar
            mode="single"
            autoFocus
            weekStartsOn={1}
            selected={selected}
            defaultMonth={selected ?? (hi && today > hi ? toDate(hi) : lo && today < lo ? toDate(lo) : undefined)}
            onSelect={(d) => d && pick(fromDate(d))}
            disabled={[...(lo ? [{ before: toDate(lo) }] : []), ...(hi ? [{ after: toDate(hi) }] : [])]}
            captionLayout="dropdown"
            startMonth={toDate(lo ?? "1950-01-01")}
            endMonth={toDate(hi ?? `${new Date().getFullYear() + 10}-12-31`)}
            className="p-3 [--cell-size:--spacing(9)] sm:[--cell-size:--spacing(8)]"
          />
          <div className="flex items-center justify-between gap-2 border-t px-3 py-2">
            <Button variant="ghost" size="sm" onClick={() => pick(today)} disabled={!todayAllowed}>
              Today
            </Button>
            {clearable && selected && (
              <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => pick("")}>
                Clear
              </Button>
            )}
          </div>
        </PopoverContent>
      </Popover>
    </FieldShell>
  );
}

/** "18:30" → "6:30 PM" */
export const time12 = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number) as [number, number];
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

/** Reads what people type: "6", "6pm", "6:30 pm", "18:30", "1830", "630a". Null when it isn't a time. */
export function parseTime(raw: string): string | null {
  const t = raw.trim().toLowerCase().replace(/\s+/g, "").replace(/\./g, "");
  const m = t.match(/^(\d{1,2})(?::?(\d{2}))?(a|am|p|pm)?$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  const ap = m[3]?.[0];
  if (min > 59) return null;
  if (ap) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (ap === "p" ? 12 : 0);
  } else if (h > 23) return null;
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

const SLOTS = Array.from({ length: 96 }, (_, i) => {
  const h = Math.floor(i / 4);
  const m = (i % 4) * 15;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
});

export function TimeField({
  id,
  value,
  onChange,
  placeholder = "Add time",
  clearable = false,
  disabled,
  className,
  "aria-label": ariaLabel,
}: {
  id?: string;
  value: string | null | undefined;
  /** Gets "HH:MM", or "" when cleared. */
  onChange: (value: string) => void;
  placeholder?: string;
  clearable?: boolean;
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
}) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  /** The highlighted row while moving with the arrow keys; unset means "follow what was typed". */
  const [active, setActive] = useState<string>();
  const current = value && /^\d{2}:\d{2}$/.test(value) ? value : null;
  const parsed = parseTime(typed);
  const options = useMemo(() => {
    const q = typed.trim().toLowerCase().replace(/\s+/g, "");
    if (!q) return SLOTS;
    // Typing narrows the list to times that start the same way ("6" → 6:00 AM, 6:15 AM … 6:45 PM).
    return SLOTS.filter((s) => {
      const label = time12(s).toLowerCase().replace(/\s+/g, "");
      return label.startsWith(q) || s.startsWith(q) || s.replace(":", "").startsWith(q);
    });
  }, [typed]);
  const pick = (v: string) => {
    onChange(v);
    setOpen(false);
    setTyped("");
    setActive(undefined);
  };
  // Open at the chosen time, or around now when there isn't one.
  const near = current ?? `${String(new Date().getHours()).padStart(2, "0")}:00`;
  const extra = parsed && !SLOTS.includes(parsed) ? parsed : null;
  const highlighted = active ?? (typed ? (extra ?? options[0] ?? "") : near);
  return (
    <FieldShell
      clear={clearable && current && !disabled ? <Clear onClear={() => onChange("")} label="Clear time" /> : undefined}
    >
      <Popover
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o) {
            setTyped("");
            setActive(undefined);
          }
        }}
      >
        <PopoverTrigger asChild>
          <button
            id={id}
            type="button"
            disabled={disabled}
            aria-label={ariaLabel ? `${ariaLabel}${current ? `: ${time12(current)}` : ""}` : undefined}
            className={cn(FIELD, clearable && current && "pr-8", className)}
          >
            <span className={cn("flex-1 truncate tabular-nums", !current && "text-muted-foreground")}>
              {current ? time12(current) : placeholder}
            </span>
            {!(clearable && current) && <ChevronDown className="size-4 text-muted-foreground" />}
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" collisionPadding={12} className="w-48 p-0">
          <Command shouldFilter={false} loop value={highlighted} onValueChange={setActive} className="rounded-lg!">
            <div className="border-b p-1">
              <CommandPrimitive.Input
                value={typed}
                onValueChange={(v) => {
                  setTyped(v);
                  setActive(undefined);
                }}
                placeholder="Type a time, e.g. 6:30pm"
                className="h-8 w-full bg-transparent px-2 text-sm outline-none placeholder:text-muted-foreground"
              />
            </div>
            <CommandList className="max-h-56 p-1">
              {extra && (
                <CommandItem value={extra} onSelect={() => pick(extra)} className="tabular-nums">
                  {time12(extra)}
                </CommandItem>
              )}
              {options.map((s) => (
                <CommandItem
                  key={s}
                  value={s}
                  onSelect={() => pick(s)}
                  data-checked={s === current || undefined}
                  className="tabular-nums"
                  ref={s === near && !typed ? (el) => el?.scrollIntoView({ block: "center" }) : undefined}
                >
                  {time12(s)}
                </CommandItem>
              ))}
              {!parsed && options.length === 0 && (
                <p className="px-2 py-3 text-center text-muted-foreground text-xs">Not a time. Try 6:30pm or 18:30.</p>
              )}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </FieldShell>
  );
}

const chip = (s: string) =>
  toDate(s).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: toDate(s).getFullYear() === new Date().getFullYear() ? undefined : "numeric",
  });

/**
 * Pick any number of dates on a calendar, for schedules no rule describes (a loan due Jan 10, Jan 25, Feb 9).
 * Tap a day to add or remove it. "Next month too" copies the latest month's days one month on.
 */
export function MultiDateField({
  id,
  value,
  onChange,
  max = 120,
}: {
  id?: string;
  value: string[];
  onChange: (value: string[]) => void;
  max?: number;
}) {
  const sorted = useMemo(() => [...new Set(value)].sort(), [value]);
  const set = (next: string[]) => onChange([...new Set(next)].sort().slice(0, max));
  const last = sorted.at(-1);
  const copyNextMonth = () => {
    if (!last) return;
    const month = last.slice(0, 7);
    const [y, m] = month.split("-").map(Number) as [number, number];
    const ny = m === 12 ? y + 1 : y;
    const nm = m === 12 ? 1 : m + 1;
    const days = new Date(ny, nm, 0).getDate();
    const added = sorted
      .filter((d) => d.startsWith(month))
      .map((d) => Math.min(Number(d.slice(8)), days))
      .map((d) => `${ny}-${String(nm).padStart(2, "0")}-${String(d).padStart(2, "0")}`);
    set([...sorted, ...added]);
  };
  return (
    <div id={id} className="grid gap-2 rounded-lg border p-2">
      <Calendar
        mode="multiple"
        weekStartsOn={1}
        selected={sorted.map(toDate)}
        defaultMonth={sorted[0] ? toDate(sorted[0]) : undefined}
        onSelect={(ds) => set((ds ?? []).map(fromDate))}
        className="mx-auto p-1 [--cell-size:--spacing(9)] sm:[--cell-size:--spacing(8)]"
      />
      <div className="grid gap-2 border-t pt-2">
        {sorted.length ? (
          <ul className="flex flex-wrap gap-1.5" aria-label="Picked due dates">
            {sorted.map((d) => (
              <li
                key={d}
                className="inline-flex h-7 items-center gap-1 rounded-full border bg-muted/50 pr-1 pl-2.5 text-xs tabular-nums"
              >
                {chip(d)}
                <button
                  type="button"
                  aria-label={`Remove ${chip(d)}`}
                  onClick={() => set(sorted.filter((x) => x !== d))}
                  className="grid size-5 place-items-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground"
                >
                  <X className="size-3" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground text-xs">Tap each due date on the calendar.</p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-muted-foreground text-xs">
            {sorted.length === 1 ? "1 date" : `${sorted.length} dates`}
          </span>
          <div className="flex gap-1">
            {sorted.length > 0 && (
              <Button type="button" variant="ghost" size="sm" className="text-muted-foreground" onClick={() => set([])}>
                Clear
              </Button>
            )}
            <Button type="button" variant="outline" size="sm" onClick={copyNextMonth} disabled={!last}>
              Next month too
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
