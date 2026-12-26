import {
  Droplet,
  HandCoins,
  House,
  Landmark,
  type LucideIcon,
  Receipt,
  ShieldCheck,
  Smartphone,
  Tv,
  Wifi,
  Zap,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { logoFor, Monogram } from "./display";

/**
 * Well-known Philippine billers with an official logo in /public/billers (app icons or marks, shown as published).
 * A bill is matched by any of its words, so "Meralco bill" and "PLDT Fibr" both find theirs.
 */
const BILLERS: { id: string; words: string[] }[] = [
  { id: "meralco", words: ["meralco"] },
  { id: "pldt", words: ["pldt", "pldt home", "fibr"] },
  { id: "smart", words: ["smart"] },
  { id: "converge", words: ["converge", "gofiber"] },
  { id: "sky", words: ["sky", "skycable", "sky fiber", "skyfiber"] },
  { id: "dito", words: ["dito"] },
  { id: "manilawater", words: ["manila water", "manilawater"] },
  { id: "primewater", words: ["primewater", "prime water"] },
  { id: "sss", words: ["sss"] },
  { id: "pagibig", words: ["pag-ibig", "pagibig", "hdmf"] },
  { id: "philhealth", words: ["philhealth"] },
  { id: "bir", words: ["bir"] },
  { id: "sunlife", words: ["sun life", "sunlife"] },
  { id: "axa", words: ["axa"] },
  { id: "prulife", words: ["pru life", "prulife", "pru"] },
  { id: "manulife", words: ["manulife"] },
  { id: "fwd", words: ["fwd"] },
  { id: "netflix", words: ["netflix"] },
  { id: "spotify", words: ["spotify"] },
  { id: "youtube", words: ["youtube"] },
  { id: "disneyplus", words: ["disney", "disney+", "disneyplus"] },
];
/** Logos with a white background and a small mark: given a white tile so they keep their shape in dark mode. */
const WHITE = new Set(["pldt", "philhealth", "bir", "sky", "manilawater", "prulife", "youtube"]);

/** Everyday kinds of bills without a single company behind them, matched by word, each with a plain icon. */
const KINDS: { icon: LucideIcon; words: string[] }[] = [
  { icon: House, words: ["rent", "upa", "condo", "dues", "association", "mortgage", "amortization", "house"] },
  { icon: Zap, words: ["electric", "electricity", "kuryente", "power"] },
  { icon: Droplet, words: ["water", "tubig", "maynilad"] },
  { icon: Wifi, words: ["internet", "wifi", "wi-fi", "fiber", "broadband"] },
  { icon: Smartphone, words: ["phone", "mobile", "postpaid", "load", "globe"] },
  { icon: ShieldCheck, words: ["insurance", "hmo", "health card", "maxicare", "intellicare"] },
  { icon: Landmark, words: ["tax", "taxes", "amilyar", "real property"] },
  { icon: Tv, words: ["subscription", "streaming", "cable", "hbo", "prime video", "viu", "iwant"] },
  { icon: HandCoins, words: ["loan", "utang", "installment", "hulugan"] },
];

/** True when `phrase` appears in `text` as whole words. */
const has = (text: string, phrase: string) =>
  new RegExp(`(^|[^a-z0-9+])${phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z0-9+])`).test(text);

export function billerFor(name: string) {
  const n = name.trim().toLowerCase();
  return BILLERS.find((b) => b.words.some((w) => has(n, w)))?.id ?? null;
}
const kindFor = (name: string) => {
  const n = name.trim().toLowerCase();
  return KINDS.find((k) => k.words.some((w) => has(n, w)))?.icon ?? null;
};

/**
 * The picture for a bill or loan: the company's logo if we know it (billers first, then banks and lenders),
 * otherwise an icon for its kind (rent, water, internet), otherwise a receipt.
 */
export function BillIcon({ name, className }: { name: string; className?: string }) {
  const id = billerFor(name);
  if (id)
    return (
      <span
        aria-hidden
        className={cn("grid size-8 shrink-0 place-items-center overflow-hidden rounded-md border bg-white", className)}
      >
        {/* biome-ignore lint/performance/noImgElement: tiny static icons, no optimisation needed */}
        <img
          src={`/billers/${id}.png`}
          alt=""
          className={cn("size-full", WHITE.has(id) ? "object-contain" : "object-cover")}
        />
      </span>
    );
  const inst = logoFor(null, name);
  if (inst) return <Monogram logo={inst} text={name.slice(0, 2).toUpperCase()} className={className} />;
  const Icon = kindFor(name) ?? Receipt;
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-8 shrink-0 place-items-center rounded-md border bg-muted text-muted-foreground",
        className,
      )}
    >
      <Icon className="size-4" />
    </span>
  );
}
