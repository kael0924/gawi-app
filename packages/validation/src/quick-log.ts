// Quick log parser: turns a short typed or spoken line (English, Filipino or Taglish) into a draft entry.
// Runs in the app; typed text is never sent anywhere. It never saves: the person confirms every draft.
import type { Meal } from "./food.ts";

export type QuickLogContext = {
  trackers: { id: string; name: string; unit: string; type: string }[];
  accounts: { id: string; name: string; currency?: string }[];
  categories: { id: string; name: string; kind: string }[];
};

export type QuickLogDraft =
  | {
      kind: "money";
      type: "expense" | "income";
      /** Centavos (or the smallest unit of the account's currency). */
      amount: number;
      /** True when the person typed ₱, php or pesos. */
      pesos: boolean;
      payee: string;
      categoryId: string | null;
      accountId: string | null;
      daysAgo: number;
      /** Said "cash" but has no cash account yet: the form offers Cash and makes the account on save. */
      cash?: boolean;
    }
  /** value is null when the tracker is clear but the amount isn't; the dialog opens empty. */
  | { kind: "tracker"; trackerId: string; value: number | null; daysAgo: number }
  | { kind: "food"; query: string; meal: Meal | null; servings: number; daysAgo: number }
  | { kind: "task"; text: string }
  | { kind: "unknown" };

const MEALS: [RegExp, Meal][] = [
  [/\s(breakfast|almusal|agahan)(?=\s)/, "breakfast"],
  [/\s(lunch|tanghalian)(?=\s)/, "lunch"],
  [/\s(dinner|supper|hapunan)(?=\s)/, "dinner"],
  [/\s(snacks?|merienda|meryenda)(?=\s)/, "snack"],
];

const BILLS =
  /\s(meralco|kuryente|electric|electricity|maynilad|manila water|water bill|tubig bill|bill|bills|pldt|globe|smart|converge|sky|internet|wifi|load|postpaid)(?=\s)/;

/** Words that point at a category; matched against the workspace's own category names. */
const CATEGORY_WORDS: [RegExp, string, "expense" | "income"][] = [
  [/\s(sahod|sweldo|suweldo|salary|payroll|13th month)(?=\s)/, "Salary", "income"],
  [/\s(freelance|commission|raket|sideline)(?=\s)/, "Freelance", "income"],
  [/\s(interest)(?=\s)/, "Interest", "income"],
  [/\s(gift from|binigay|bigay ni|regalo galing)(?=\s)/, "Gifts", "income"],
  [BILLS, "Bills and utilities", "expense"],
  // Delivery apps first, so "grab food" is dining and "grab mart" groceries, not a ride.
  [/\s(grab ?mart|panda ?mart|metromart|pick ?a ?roo|pickaroo)(?=\s)/, "Groceries", "expense"],
  [/\s(grab ?food|food ?panda|shopee ?food|angkas food|joyride food|move ?it food)(?=\s)/, "Dining out", "expense"],
  [
    /\s(grab|grab ?car|grab ?taxi|angkas|joyride|move ?it|indrive|in ?drive|gsm|green ?gsm|xanh ?sm|lalamove|toktok|borzo|mr ?speedy|transportify|jeep|jeepney|tricycle|trike|bus|p2p|mrt|lrt|taxi|toll|autosweep|easytrip|gas|gasolina|diesel|parking|pamasahe|fare|beep)(?=\s)/,
    "Transport",
    "expense",
  ],
  [
    /\s(jollibee|mcdo|mcdonalds|kfc|chowking|greenwich|mang inasal|shakeys|starbucks|wendys|kain|ulam|lunch|dinner|breakfast|almusal|tanghalian|hapunan|merienda|meryenda|coffee|kape|milk ?tea|resto|restaurant|karinderya|carinderia|foodpanda|grabfood|samgyup)(?=\s)/,
    "Dining out",
    "expense",
  ],
  [
    /\s(grocery|groceries|puregold|sm market|savemore|landers|s&r|palengke|market|alfamart|7-?eleven|ministop|sari-?sari)(?=\s)/,
    "Groceries",
    "expense",
  ],
  [/\s(rent|upa|renta|condo|dorm|association dues)(?=\s)/, "Rent and housing", "expense"],
  [
    /\s(gamot|medicine|pharmacy|mercury|watsons|doctor|checkup|check-up|hospital|dentist|clinic)(?=\s)/,
    "Health",
    "expense",
  ],
  [/\s(tuition|school|books?|libro|matrikula)(?=\s)/, "Education", "expense"],
  [/\s(movie|sine|netflix|spotify|concert|games?|steam)(?=\s)/, "Entertainment", "expense"],
  [/\s(haircut|gupit|salon|barber|spa|massage|masahe)(?=\s)/, "Personal care", "expense"],
  [/\s(regalo|gift|pasalubong|birthday)(?=\s)/, "Family and gifts", "expense"],
  [/\s(shopee|lazada|shopping|damit|clothes|shoes|sapatos|uniqlo|mall)(?=\s)/, "Shopping", "expense"],
  [/\s(fee|charge|service charge|transfer fee)(?=\s)/, "Fees and charges", "expense"],
];

/** Aliases people type for accounts; matched against the workspace's account names. */
const ACCOUNT_ALIASES: [RegExp, RegExp][] = [
  [/\s(gcash|g-cash)(?=\s)/, /gcash/],
  [/\s(maya|paymaya)(?=\s)/, /maya/],
  // Whole words only: "cash" must not pick GCash.
  [/\s(cash|pera|wallet|bulsa)(?=\s)/, /\b(cash|wallet|pitaka)\b/],
  [/\s(credit card|cc|card)(?=\s)/, /credit|card/],
];

const TRACKER_WORDS: [RegExp, RegExp][] = [
  [/\s(water|tubig|drink|drank|uminom|inom)(?=\s)/, /water|tubig/],
  [/\s(weight|timbang|weigh|bigat)(?=\s)/, /weight|timbang/],
  [/\s(sleep|slept|tulog|natulog)(?=\s)/, /sleep|tulog/],
  [
    /\s(exercise|workout|gym|run|ran|takbo|tumakbo|jog|walk|lakad|naglakad|swim|bike|cardio)(?=\s)/,
    /exercise|workout|gym|run|walk/,
  ],
  [/\s(steps|hakbang)(?=\s)/, /steps|hakbang/],
];

const norm = (s: string) => ` ${s.toLowerCase().replace(/\s+/g, " ").trim()} `;

type Amount = { cents: number; text: string; marked: boolean };

/** Every money-looking number: "1.5k", "₱1,250", "180 pesos", "php 99.50". */
function amounts(s: string): Amount[] {
  const re = /\s(₱|php\s?|p(?=\d))?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?(k)?(?:\s?(pesos?|piso|php))?(?=\s)/gi;
  const out: Amount[] = [];
  for (const m of s.matchAll(re)) {
    const whole = Number(m[2]!.replace(/,/g, ""));
    const frac = m[3] ? Number(m[3].padEnd(2, "0")) : 0;
    let cents = whole * 100 + frac;
    if (m[4]) cents *= 1000;
    if (cents > 0) out.push({ cents, text: m[0], marked: !!(m[1] || m[4] || m[5]) });
  }
  return out;
}

/** The price: a marked amount if there is one, otherwise the last number ("grab 2 pax 180" is 180). */
const priceOf = (all: Amount[]) => all.find((a) => a.marked) ?? all.at(-1) ?? null;

function daysAgoOf(s: string): { days: number; text: string | null } {
  const m = s.match(/\s(kahapon|yesterday|kagabi|last night)(?=\s)/);
  return m ? { days: 1, text: m[0] } : { days: 0, text: null };
}

/** Brand names as the companies write them, for the payee. */
const BRANDS: [RegExp, string][] = [
  [/^grab ?food$/i, "GrabFood"],
  [/^grab ?mart$/i, "GrabMart"],
  [/^grab ?(car|taxi)?$/i, "Grab"],
  [/^food ?panda$/i, "foodpanda"],
  [/^panda ?mart$/i, "pandamart"],
  [/^shopee ?food$/i, "ShopeeFood"],
  [/^angkas( food)?$/i, "Angkas"],
  [/^joyride( food)?$/i, "JoyRide"],
  [/^move ?it( food)?$/i, "Move It"],
  [/^in ?drive$/i, "inDrive"],
  [/^(green ?)?gsm$/i, "GSM"],
  [/^xanh ?sm$/i, "Xanh SM"],
  [/^lalamove$/i, "Lalamove"],
  [/^toktok$/i, "toktok"],
  [/^borzo$/i, "Borzo"],
  [/^mr ?speedy$/i, "Mr. Speedy"],
  [/^transportify$/i, "Transportify"],
  [/^metromart$/i, "MetroMart"],
  [/^pick ?a ?roo|pickaroo$/i, "Pick.A.Roo"],
];
const brandName = (s: string) => BRANDS.find(([re]) => re.test(s.trim()))?.[1];

const titleCase = (s: string) =>
  s
    .trim()
    .split(" ")
    .filter(Boolean)
    .map((w) => w[0]!.toUpperCase() + w.slice(1))
    .join(" ");

/** A value in the tracker's own unit, or null when the text has no clear one. */
function trackerValue(s: string, t: QuickLogContext["trackers"][number]): number | null {
  const u = t.unit.toLowerCase();
  if (t.type === "duration") {
    const hm = s.match(
      /(\d+(?:\.\d+)?)\s?(?:h|hr|hrs|hours?|oras)(?:\s?(?:and\s)?(\d+)\s?(?:m|min|mins|minutes?|minuto))?(?=\s)/,
    );
    if (hm) return Math.round(Number(hm[1]) * 60 + (hm[2] ? Number(hm[2]) : 0));
    const m = s.match(/(\d+)\s?(?:m|min|mins|minutes?|minuto)(?=\s)/);
    if (m) return Number(m[1]);
    const bare = s.match(/\s(\d+(?:\.\d+)?)(?=\s)/);
    if (!bare) return null;
    const n = Number(bare[1]);
    // "tulog 8" means hours; other durations ("takbo 30") mean minutes.
    return /sleep|tulog/.test(t.name.toLowerCase()) && n <= 16 ? Math.round(n * 60) : Math.round(n);
  }
  if (u === "ml") {
    const l = s.match(/(\d+(?:\.\d+)?)\s?(?:l|liters?|litres?|litro)(?=\s)/);
    if (l) return Math.round(Number(l[1]) * 1000);
    const g = s.match(/(\d+)\s?(?:glass(?:es)?|baso|cups?|tasa)(?=\s)/);
    if (g) return Number(g[1]) * 250;
    const ml = s.match(/(\d+)\s?ml(?=\s)/);
    return ml ? Number(ml[1]) : null; // a bare number is too ambiguous for water
  }
  if (u === "kg") {
    const lb = s.match(/(\d+(?:\.\d+)?)\s?(?:lbs?|pounds?)(?=\s)/);
    if (lb) return Math.round(Number(lb[1]) * 0.45359237 * 10) / 10;
  }
  const n = s.match(/\s(\d+(?:\.\d+)?)\s?(?:kg|kgs|kilos?)?(?=\s)/);
  return n ? Number(n[1]) : null;
}

export function parseQuickLog(input: string, ctx: QuickLogContext): QuickLogDraft {
  let s = norm(input);
  if (s.trim() === "") return { kind: "unknown" };

  // Task: "todo call mama", "remind me to pay rent", "gawin: laundry"
  const task = s.match(/^\s(?:todo|to do|task|gawin|remind me to|paalala)\s*:?\s(.+)$/);
  if (task) return { kind: "task", text: task[1]!.trim() };

  const when = daysAgoOf(s);
  if (when.text) s = s.replace(when.text, " ");

  const all = amounts(s);
  // A bill or a typed currency means money, even when a tracker word is in it ("water bill 850").
  const moneyish = BILLS.test(s) || all.some((a) => a.marked) || /\s(bayad|paid|binayaran|gastos|spent)(?=\s)/.test(s);

  if (!moneyish) {
    // Tracker by its own name first ("guitar practice 45 min"), then by common words.
    for (const t of ctx.trackers) {
      const name = t.name.toLowerCase().trim();
      if (name.length < 3 || !s.includes(` ${name} `)) continue;
      return {
        kind: "tracker",
        trackerId: t.id,
        value: trackerValue(s.replace(` ${name} `, " "), t),
        daysAgo: when.days,
      };
    }
    for (const [said, named] of TRACKER_WORDS) {
      if (!said.test(s)) continue;
      const t = ctx.trackers.find((t) => named.test(t.name.toLowerCase()));
      if (t) return { kind: "tracker", trackerId: t.id, value: trackerValue(s, t), daysAgo: when.days };
    }
  }

  const price = priceOf(all);
  const meal = MEALS.find(([re]) => re.test(s))?.[1] ?? null;
  const ate = /\s(ate|kumain|nag-?almusal|nagtanghalian|naghapunan|kinain)(?=\s)/.test(s);

  // Food: something eaten with no price ("lunch chickenjoy", "kumain ng big mac", "almusal 2 pandesal").
  // A small bare number next to a meal is a count of servings, not a price.
  const count = all.length === 1 && !all[0]!.marked && all[0]!.cents <= 2000 ? all[0]! : null;
  if ((meal || ate) && (!price || count)) {
    let q = s;
    for (const [re] of MEALS) q = q.replace(re, " ");
    if (count) q = q.replace(count.text, " ");
    q = q
      .replace(/\s(ate|kumain|kinain|nag-?almusal|nagtanghalian|naghapunan|ng|ako|for|at|sa|para|na)(?=\s)/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (q) return { kind: "food", query: q, meal, servings: count ? count.cents / 100 : 1, daysAgo: when.days };
  }

  if (price) {
    let rest = s.replace(price.text, " ");
    const cat = CATEGORY_WORDS.find(([re]) => re.test(rest));
    const type: "expense" | "income" =
      cat?.[2] === "income" || /\s(income|received|natanggap|kita)(?=\s)/.test(rest) ? "income" : "expense";
    const want = type === "income" && cat?.[2] !== "income" ? null : cat?.[1].toLowerCase();
    const categoryId =
      (want && ctx.categories.find((c) => c.kind === type && c.name.toLowerCase() === want)?.id) || null;

    let accountId: string | null = null;
    for (const a of ctx.accounts) {
      const n = a.name.toLowerCase();
      if (n.length >= 3 && rest.includes(` ${n} `)) {
        accountId = a.id;
        rest = rest.replace(` ${n} `, " ");
        break;
      }
    }
    let cash = false;
    if (!accountId) {
      for (const [said, named] of ACCOUNT_ALIASES) {
        const m = rest.match(said);
        if (!m) continue;
        const a = ctx.accounts.find((a) => named.test(a.name.toLowerCase()));
        if (a) {
          accountId = a.id;
          rest = rest.replace(m[0], " ");
        } else if (named.test("cash")) {
          cash = true;
          rest = rest.replace(m[0], " ");
        }
        break;
      }
    }
    const said = rest
      .replace(
        /\s(gamit|using|via|from|sa|ng|para|for|on|paid|bayad|binayaran|gastos|spent|income|received|natanggap|kita|pesos?|piso|php)(?=\s)/g,
        " ",
      )
      .replace(/\s+/g, " ");
    const payee = (
      brandName(said) ??
      titleCase(
        rest
          .replace(
            /\s(gamit|using|via|from|sa|ng|para|for|on|paid|bayad|binayaran|gastos|spent|income|received|natanggap|kita|pesos?|piso|php)(?=\s)/g,
            " ",
          )
          .replace(/\s+/g, " "),
      )
    ).slice(0, 80);
    return {
      kind: "money",
      type,
      amount: price.cents,
      pesos: price.marked && !/k\s*$/.test(price.text.trim()),
      payee,
      categoryId,
      accountId,
      daysAgo: when.days,
      ...(cash ? { cash: true } : {}),
    };
  }

  return { kind: "unknown" };
}
