"use client";

import { ChevronDownIcon } from "lucide-react";
import * as React from "react";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export type ComboboxOption = {
  value: string;
  label: string;
  /** Shown before the label, in the list and in the field (a logo or a dot). */
  icon?: React.ReactNode;
  /** Quiet text after the label, such as "you owe". */
  hint?: string;
  /** Extra words that should find this option when searching. */
  keywords?: string[];
};

export type ComboboxGroup = { label?: string; options: ComboboxOption[] };

/**
 * The searchable dropdown for lists that grow with your data (accounts, categories, currencies, lists).
 * shadcn's combobox pattern: a Radix Popover holding a cmdk Command list, opening below the field and as wide as
 * it, with type-to-filter, arrow keys and Enter. Short fixed lists keep using Select.
 */
export function Combobox({
  id,
  value,
  onChange,
  groups,
  placeholder = "Choose",
  searchPlaceholder = "Search",
  empty = "Nothing matches.",
  action,
  disabled,
  className,
  hintInField = true,
  "aria-label": ariaLabel,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  groups: ComboboxGroup[];
  placeholder?: string;
  searchPlaceholder?: string;
  empty?: string;
  /** A last row that does something instead of picking, such as "Add an account". */
  action?: { label: string; icon?: React.ReactNode; onSelect: () => void };
  disabled?: boolean;
  className?: string;
  /** Off for a narrow field (a currency code): the hint then shows only in the list. */
  hintInField?: boolean;
  "aria-label"?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const all = groups.flatMap((g) => g.options);
  const selected = all.find((o) => o.value === value);
  // A search box only earns its place once the list is long enough to scroll.
  const searchable = all.length > 7;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          id={id}
          role="combobox"
          aria-expanded={open}
          aria-label={ariaLabel}
          disabled={disabled}
          className={cn(
            // Same look as the Select field, so both kinds of dropdown sit side by side in a form.
            "flex h-8 w-full select-none items-center justify-between gap-1.5 whitespace-nowrap rounded-lg border border-input bg-transparent py-2 pr-2 pl-2.5 text-left text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-expanded:border-ring dark:bg-input/30 dark:hover:bg-input/50",
            className,
          )}
        >
          <span className={cn("flex min-w-0 items-center gap-1.5", !selected && "text-muted-foreground")}>
            {selected?.icon}
            <span className="truncate">{selected ? selected.label : placeholder}</span>
            {hintInField && selected?.hint && (
              <span className="shrink-0 text-muted-foreground text-xs">{selected.hint}</span>
            )}
          </span>
          <ChevronDownIcon
            className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")}
          />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-(--radix-popover-trigger-width) min-w-56 gap-0 p-0"
        onOpenAutoFocus={(e) => {
          // On phones, don't pop the keyboard up over a short list.
          if (!searchable) e.preventDefault();
        }}
      >
        <Command>
          {searchable && <CommandInput placeholder={searchPlaceholder} />}
          <CommandList className="max-h-72">
            <CommandEmpty>{empty}</CommandEmpty>
            {groups
              .filter((g) => g.options.length)
              .map((g, i) => (
                <CommandGroup key={g.label ?? i} heading={g.label}>
                  {g.options.map((o) => (
                    <CommandItem
                      key={o.value}
                      value={`${o.label} ${o.value}`}
                      keywords={o.keywords}
                      data-checked={o.value === value}
                      onSelect={() => {
                        onChange(o.value);
                        setOpen(false);
                      }}
                    >
                      {o.icon}
                      <span className="truncate">{o.label}</span>
                      {o.hint && <span className="shrink-0 text-muted-foreground text-xs">{o.hint}</span>}
                    </CommandItem>
                  ))}
                </CommandGroup>
              ))}
            {action && (
              <>
                <CommandSeparator />
                <CommandGroup>
                  <CommandItem
                    value={`__action ${action.label}`}
                    onSelect={() => {
                      setOpen(false);
                      action.onSelect();
                    }}
                  >
                    {action.icon}
                    {action.label}
                  </CommandItem>
                </CommandGroup>
              </>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
