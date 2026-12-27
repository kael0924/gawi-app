import { z } from "zod";

/** Up to ₱10 billion, in centavos. */
const MAX = 1_000_000_000_000;
export const centavos = z.number().int().min(1, "Enter an amount").max(MAX, "That amount is too large");
const signedCentavos = z.number().int().min(-MAX).max(MAX);
const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
  .refine((d) => new Date(`${d}T00:00:00Z`).toISOString().startsWith(d), "Not a real date");

/**
 * Currencies an account can hold. All use two decimals, so amounts stay in hundredths like centavos.
 * `feed` says the daily reference feed (ECB, via Frankfurter) has a rate; the others need one typed in.
 */
export const CURRENCIES = [
  { code: "PHP", name: "Philippine peso", symbol: "₱", feed: true },
  { code: "USD", name: "US dollar", symbol: "US$", feed: true },
  { code: "SGD", name: "Singapore dollar", symbol: "S$", feed: true },
  { code: "EUR", name: "Euro", symbol: "€", feed: true },
  { code: "GBP", name: "British pound", symbol: "£", feed: true },
  { code: "AUD", name: "Australian dollar", symbol: "A$", feed: true },
  { code: "CAD", name: "Canadian dollar", symbol: "C$", feed: true },
  { code: "NZD", name: "New Zealand dollar", symbol: "NZ$", feed: true },
  { code: "HKD", name: "Hong Kong dollar", symbol: "HK$", feed: true },
  { code: "CNY", name: "Chinese yuan", symbol: "CN¥", feed: true },
  { code: "MYR", name: "Malaysian ringgit", symbol: "RM", feed: true },
  { code: "THB", name: "Thai baht", symbol: "฿", feed: true },
  { code: "CHF", name: "Swiss franc", symbol: "CHF ", feed: true },
  { code: "AED", name: "UAE dirham", symbol: "AED ", feed: false },
  { code: "SAR", name: "Saudi riyal", symbol: "SAR ", feed: false },
  { code: "QAR", name: "Qatari riyal", symbol: "QAR ", feed: false },
] as const;
export type CurrencyCode = (typeof CURRENCIES)[number]["code"];
export const CURRENCY_CODES = CURRENCIES.map((c) => c.code) as [CurrencyCode, ...CurrencyCode[]];
/** Totals are shown in pesos. */
export const BASE_CURRENCY = "PHP";
export const currencySymbol = (code: string) => CURRENCIES.find((c) => c.code === code)?.symbol ?? `${code} `;

export const ACCOUNT_KINDS = ["cash", "ewallet", "bank", "savings", "credit_card", "bnpl", "loan", "other"] as const;
export const LIABILITY_KINDS = ["credit_card", "bnpl", "loan"] as const;
export const ACCOUNT_KIND_LABEL: Record<(typeof ACCOUNT_KINDS)[number], string> = {
  cash: "Cash",
  ewallet: "E-wallet",
  bank: "Bank account",
  savings: "Savings",
  credit_card: "Credit card",
  bnpl: "Buy now, pay later",
  loan: "Loan",
  other: "Other",
};
export const isLiability = (kind: string) => (LIABILITY_KINDS as readonly string[]).includes(kind);

/**
 * Institutions are labels only (no bank connections). Names of well-known Philippine banks, digital banks,
 * e-wallets, BNPL providers and government funds. TODO: admin-managed list seeded from the BSP directory and
 * InstaPay/PESONet participants (PLAN §7); "Other" covers anything missing meanwhile.
 */
export type Institution = { id: string; name: string; short: string; type: string; aliases: string[] };
const I = (id: string, name: string, short: string, type: string, aliases: string[] = []): Institution => ({
  id,
  name,
  short,
  type,
  aliases,
});
export const INSTITUTIONS: Institution[] = [
  I("gcash", "GCash", "GC", "ewallet", ["g-cash", "mynt"]),
  I("maya", "Maya", "MY", "ewallet", ["paymaya"]),
  I("shopeepay", "ShopeePay", "SP", "ewallet", ["shopee"]),
  I("grabpay", "GrabPay", "GP", "ewallet", ["grab"]),
  I("coinsph", "Coins.ph", "CO", "ewallet", ["coins"]),
  // Multi-currency wallet: often holds US$, S$ or € pay from work abroad.
  I("wise", "Wise", "WI", "ewallet", ["transferwise", "wise wallet"]),
  I("payoneer", "Payoneer", "PY", "ewallet", ["payoneer wallet"]),
  I("gotyme", "GoTyme Bank", "GT", "digital", ["go tyme"]),
  I("mayabank", "Maya Bank", "MB", "digital", ["maya savings"]),
  I("tonik", "Tonik", "TN", "digital"),
  I("uniondigital", "UnionDigital Bank", "UD", "digital", ["union digital"]),
  // SeaBank Philippines is now MariBank; the id stays so saved accounts keep their label.
  I("seabank", "MariBank", "MB", "digital", ["seabank", "sea bank", "mari bank"]),
  I("cimb", "CIMB Bank Philippines", "CI", "digital", ["cimb"]),
  I("bdo", "BDO Unibank", "BDO", "bank", ["banco de oro"]),
  I("bpi", "Bank of the Philippine Islands", "BPI", "bank", ["bpi"]),
  I("metrobank", "Metrobank", "MBT", "bank", ["metropolitan bank"]),
  I("landbank", "Land Bank of the Philippines", "LBP", "bank", ["landbank"]),
  I("pnb", "Philippine National Bank", "PNB", "bank"),
  I("securitybank", "Security Bank", "SEC", "bank", ["secb"]),
  I("unionbank", "UnionBank of the Philippines", "UB", "bank", ["ubp"]),
  I("rcbc", "RCBC", "RC", "bank", ["rizal commercial banking"]),
  I("chinabank", "China Banking Corporation", "CBC", "bank", ["chinabank"]),
  I("eastwest", "EastWest Bank", "EW", "bank", ["east west"]),
  I("psbank", "PSBank", "PS", "bank", ["philippine savings bank"]),
  I("aub", "Asia United Bank", "AUB", "bank"),
  // Lending inside the GCash and Shopee apps; separate accounts so each loan has its own balance.
  I("gloan", "GLoan", "GL", "lending", ["g loan", "gcash loan", "gcash gloan", "fuse lending"]),
  I("ggives", "GGives", "GG", "bnpl", ["g gives", "gcash ggives", "fuse financing"]),
  I("spaylater", "SPayLater", "SPL", "bnpl", ["shopee paylater", "shopee pay later", "spay later", "s paylater"]),
  I("sloan", "SLoan", "SL", "lending", ["shopee loan", "shopee loans", "s loan", "sloans"]),
  I("billease", "BillEase", "BE", "bnpl"),
  I("atome", "Atome", "AT", "bnpl"),
  I("homecredit", "Home Credit", "HC", "bnpl"),
  I("kredivo", "Kredivo", "KR", "bnpl"),
  I("mocamoca", "MocaMoca", "MM", "lending", ["moca moca", "copperstone"]),
  I("megapeso", "Mega Peso", "MP", "lending", ["megapeso", "ceimmarj"]),
  I("tala", "Tala", "TA", "lending"),
  I("sss", "SSS", "SSS", "gov", ["social security system"]),
  I("pagibig", "Pag-IBIG Fund", "PI", "gov", ["hdmf"]),
  I("gsis", "GSIS", "GS", "gov"),
];

export const DEFAULT_CATEGORIES = {
  expense: [
    "Groceries",
    "Dining out",
    "Transport",
    "Bills and utilities",
    "Rent and housing",
    "Shopping",
    "Health",
    "Education",
    "Entertainment",
    "Personal care",
    "Family and gifts",
    "Fees and charges",
    "Other",
  ],
  income: ["Salary", "Business", "Freelance", "Gifts", "Interest", "Other income"],
} as const;

export const accountInput = z.object({
  name: z.string().trim().min(1, "Name the account").max(60),
  kind: z.enum(ACCOUNT_KINDS),
  institutionId: z.string().max(40).nullable().optional(),
  institutionOther: z.string().trim().max(60).nullable().optional(),
  openingBalance: signedCentavos.default(0),
  currency: z.enum(CURRENCY_CODES).default("PHP"),
});
export const accountUpdate = accountInput.partial().extend({ archived: z.boolean().optional() });

export const categoryInput = z.object({
  name: z.string().trim().min(1).max(40),
  kind: z.enum(["expense", "income"]),
  parentId: z.uuid().nullable().optional(),
});

export const transactionInput = z
  .object({
    type: z.enum(["expense", "income", "transfer"]),
    amount: centavos,
    accountId: z.uuid(),
    toAccountId: z.uuid().nullable().optional(),
    /** Transfers between currencies: the amount that arrived, in the other account's currency. */
    toAmount: centavos.nullable().optional(),
    categoryId: z.uuid().nullable().optional(),
    occurredOn: day.optional(),
    payee: z.string().trim().max(80).nullable().optional(),
    note: z.string().trim().max(500).nullable().optional(),
    paidBy: z.uuid().nullable().optional(),
  })
  .refine((t) => t.type !== "transfer" || (!!t.toAccountId && t.toAccountId !== t.accountId), {
    message: "Pick two different accounts for a transfer",
    path: ["toAccountId"],
  });
export const transactionUpdate = z.object({
  type: z.enum(["expense", "income", "transfer"]).optional(),
  amount: centavos.optional(),
  accountId: z.uuid().optional(),
  toAccountId: z.uuid().nullable().optional(),
  toAmount: centavos.nullable().optional(),
  categoryId: z.uuid().nullable().optional(),
  occurredOn: day.optional(),
  payee: z.string().trim().max(80).nullable().optional(),
  note: z.string().trim().max(500).nullable().optional(),
  paidBy: z.uuid().nullable().optional(),
});
export const transactionQuery = z
  .object({
    q: z.string().trim().max(100).optional(),
    account: z.uuid().optional(),
    category: z.uuid().optional(),
    type: z.enum(["expense", "income", "transfer"]).optional(),
    from: day.optional(),
    to: day.optional(),
    cursor: z.string().max(200).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, { message: "From must be before To", path: ["from"] });
export const monthQuery = z.object({
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use YYYY-MM")
    .optional(),
});
export const budgetInput = z.object({
  categoryId: z.uuid(),
  monthlyLimit: centavos,
  alertAt80: z.boolean().optional(),
});
export const budgetUpdate = z.object({ monthlyLimit: centavos.optional(), alertAt80: z.boolean().optional() });

export type AccountInput = z.input<typeof accountInput>;
export type TransactionInput = z.input<typeof transactionInput>;

/** "1,234.50" or "₱1234.5" → 123450 centavos; null if it isn't a positive amount. */
export function parsePesos(text: string): number | null {
  const clean = text.replace(/[₱,\s]/g, "");
  if (!/^\d+(\.\d{0,2})?$/.test(clean)) return null;
  const [whole, frac = ""] = clean.split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}

/** 123450 → "₱1,234.50" (negative values get a real minus sign). */
export function formatPesos(c: number, opts: { sign?: boolean; currency?: string } = {}) {
  const abs = Math.abs(c);
  const s = `${currencySymbol(opts.currency ?? "PHP")}${Math.floor(abs / 100).toLocaleString("en-US")}.${String(abs % 100).padStart(2, "0")}`;
  if (c < 0) return `\u2212${s}`;
  return opts.sign && c > 0 ? `+${s}` : s;
}

const optDay = day.nullable().optional();
const rule = z.string().trim().min(1, "Pick how often it repeats").max(120);

export const billInput = z.object({
  name: z.string().trim().min(1, "Name the bill").max(60),
  /** A bill you pay, or income that arrives on a schedule (salary, allowance, reimbursement). */
  type: z.enum(["expense", "income"]).optional(),
  /** Recurring income can be in another currency; bills stay in pesos. */
  currency: z.enum(CURRENCY_CODES).optional(),
  amount: centavos,
  /** An RRULE, or "CUSTOM" with dueDates. */
  recurrence: rule,
  nextDue: day,
  /** Picked due dates when recurrence is "CUSTOM", e.g. a loan due Jan 10, Jan 25, Feb 9. */
  dueDates: z.array(day).max(120, "At most 120 dates").nullable().optional(),
  accountId: z.uuid().nullable().optional(),
  categoryId: z.uuid().nullable().optional(),
  /** A loan or card account each payment comes off. */
  payToAccountId: z.uuid().nullable().optional(),
  /** Ends after this many payments, counting the next due date as the first. Saved as the rule's last day. */
  endsAfter: z.number().int().min(1, "At least 1 payment").max(600, "At most 600 payments").optional(),
});
export const billUpdate = billInput.partial().extend({ archived: z.boolean().optional() });
export const billPay = z.object({ amount: centavos, accountId: z.uuid(), paidOn: day.optional() });

export const loanInput = z.object({
  name: z.string().trim().min(1, "Name the loan").max(60),
  institutionId: z.string().max(40).nullable().optional(),
  institutionOther: z.string().trim().max(60).nullable().optional(),
  principal: centavos,
  /** 0 to 100% a year, in basis points. */
  annualRateBp: z.number().int().min(0).max(10000),
  termMonths: z.number().int().min(1, "At least 1 month").max(480, "At most 40 years"),
  firstDue: day,
  accountId: z.uuid().nullable().optional(),
  payToAccountId: z.uuid().nullable().optional(),
});
export const loanUpdate = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  accountId: z.uuid().nullable().optional(),
  payToAccountId: z.uuid().nullable().optional(),
  archived: z.boolean().optional(),
});
export const loanPay = z.object({ accountId: z.uuid(), paidOn: day.optional() });

export const debtInput = z.object({
  person: z.string().trim().min(1, "Who is it with?").max(60),
  direction: z.enum(["they_owe", "i_owe"]),
  total: centavos,
  note: z.string().trim().max(200).nullable().optional(),
  startedOn: day.optional(),
  /** When the money left or entered one of your accounts at the start. */
  accountId: z.uuid().nullable().optional(),
});
export const debtUpdate = z.object({
  person: z.string().trim().min(1).max(60).optional(),
  note: z.string().trim().max(200).nullable().optional(),
});
export const debtPayment = z.object({
  amount: centavos,
  paidOn: day.optional(),
  accountId: z.uuid().nullable().optional(),
});

export const savingsInput = z.object({
  name: z.string().trim().min(1, "Name the goal").max(60),
  target: centavos,
  targetDate: optDay,
  accountId: z.uuid().nullable().optional(),
});
export const savingsUpdate = savingsInput.partial().extend({ archived: z.boolean().optional() });
export const savingsContribution = z.object({
  amount: z
    .number()
    .int()
    .min(-MAX)
    .max(MAX)
    .refine((n) => n !== 0, "Enter an amount"),
  madeOn: day.optional(),
});

export type BillInput = z.input<typeof billInput>;
export type LoanInput = z.input<typeof loanInput>;
export type DebtInput = z.input<typeof debtInput>;
export type SavingsInput = z.input<typeof savingsInput>;

export const fxOverrideInput = z.object({
  code: z.enum(CURRENCY_CODES).refine((c) => c !== "PHP", "Pesos need no rate"),
  /** Pesos for one unit; null removes your rate and goes back to the daily one. */
  phpPerUnit: z.number().positive().max(100_000).nullable(),
});

/** Show each currency's totals on their own, or everything converted into one currency. */
export const moneyPrefsInput = z.object({
  totals: z.enum(["separate", "convert"]),
  currency: z.enum(CURRENCY_CODES).default("PHP"),
});
