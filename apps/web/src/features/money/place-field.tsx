"use client";
import { Car, History, PencilLine, Receipt, ShoppingBag, ShoppingBasket, UtensilsCrossed } from "lucide-react";
import { useState } from "react";
import { Combobox, type ComboboxGroup } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";

/** Common places in the Philippines, each with the category it usually belongs to. */
const PLACES: { label: string; category: string; icon: typeof Car; names: string[] }[] = [
  {
    label: "Rides",
    category: "Transport",
    icon: Car,
    names: [
      "Grab",
      "Angkas",
      "JoyRide",
      "Move It",
      "inDrive",
      "GSM",
      "Lalamove",
      "toktok",
      "Jeepney",
      "Tricycle",
      "Bus",
      "MRT",
      "LRT",
      "Taxi",
      "Gas",
      "Parking",
      "Toll",
    ],
  },
  {
    label: "Food and delivery",
    category: "Dining out",
    icon: UtensilsCrossed,
    names: [
      "GrabFood",
      "foodpanda",
      "Jollibee",
      "McDonald's",
      "Chowking",
      "Mang Inasal",
      "KFC",
      "Greenwich",
      "Starbucks",
      "Karinderya",
    ],
  },
  {
    label: "Groceries",
    category: "Groceries",
    icon: ShoppingBasket,
    names: [
      "SM Supermarket",
      "Puregold",
      "Robinsons Supermarket",
      "7-Eleven",
      "Alfamart",
      "pandamart",
      "GrabMart",
      "Palengke",
    ],
  },
  {
    label: "Shopping",
    category: "Shopping",
    icon: ShoppingBag,
    names: ["Shopee", "Lazada", "TikTok Shop", "SM Store", "Uniqlo"],
  },
  {
    label: "Bills",
    category: "Bills and utilities",
    icon: Receipt,
    names: ["Meralco", "Maynilad", "Manila Water", "PLDT", "Globe", "Smart", "Converge"],
  },
];
const OTHER = "__other";

/** The category a known place usually belongs to, for filling an empty category. */
export const placeCategory = (name: string) =>
  PLACES.find((g) => g.names.some((n) => n.toLowerCase() === name.trim().toLowerCase()))?.category ?? null;

/**
 * "Where" for an expense: a searchable list of common places with icons, the person's recent ones first, and
 * "Other" to type any name. A name that isn't in the list (typed before, or from Quick log) shows as typed text.
 */
export function PlaceField({
  id,
  value,
  onChange,
  recent = [],
}: {
  id: string;
  value: string;
  /** category: the usual category for a listed place, so the form can fill an empty one. */
  onChange: (name: string, category: string | null) => void;
  recent?: string[];
}) {
  const known = (v: string) =>
    !v.trim() ||
    recent.some((r) => r.toLowerCase() === v.trim().toLowerCase()) ||
    PLACES.some((g) => g.names.some((n) => n.toLowerCase() === v.trim().toLowerCase()));
  const [typing, setTyping] = useState(() => !known(value));

  if (typing)
    return (
      <div className="flex gap-2">
        <Input
          id={id}
          autoFocus={!value}
          maxLength={80}
          placeholder="Type the store, person or service"
          value={value}
          onChange={(e) => onChange(e.target.value, null)}
        />
        <button
          type="button"
          className="shrink-0 text-muted-foreground text-xs underline underline-offset-4 hover:text-foreground"
          onClick={() => {
            setTyping(false);
            if (!known(value)) onChange("", null);
          }}
        >
          Pick from list
        </button>
      </div>
    );

  const listed = new Set(PLACES.flatMap((g) => g.names.map((n) => n.toLowerCase())));
  const mine = recent.filter((r) => !listed.has(r.toLowerCase())).slice(0, 6);
  const match = (v: string) => {
    for (const g of PLACES) for (const n of g.names) if (n.toLowerCase() === v.trim().toLowerCase()) return n;
    return recent.find((r) => r.toLowerCase() === v.trim().toLowerCase()) ?? v;
  };
  const groups: ComboboxGroup[] = [
    ...(mine.length
      ? [
          {
            label: "Recent",
            options: mine.map((n) => ({
              value: n,
              label: n,
              icon: <History className="size-4 text-muted-foreground" />,
            })),
          },
        ]
      : []),
    ...PLACES.map((g) => ({
      label: g.label,
      options: g.names.map((n) => ({
        value: n,
        label: n,
        keywords: [g.label, g.category],
        icon: <g.icon className="size-4 text-muted-foreground" />,
      })),
    })),
    {
      options: [
        { value: OTHER, label: "Other, type it", icon: <PencilLine className="size-4 text-muted-foreground" /> },
      ],
    },
  ];
  return (
    <Combobox
      id={id}
      value={value ? match(value) : ""}
      onChange={(v) => {
        if (v === OTHER) {
          setTyping(true);
          onChange("", null);
        } else onChange(v, placeCategory(v));
      }}
      groups={groups}
      placeholder="Store, person or service"
      searchPlaceholder="Search places"
      empty="Not in the list. Pick Other to type it."
    />
  );
}
