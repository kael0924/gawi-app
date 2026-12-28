// Gawi domain tables. Every tenant table spreads `tenantColumns` (PLAN §5).

import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { organization, session, user } from "./auth.ts";

export const tenantColumns = {
  workspaceId: uuid()
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  createdBy: uuid()
    .notNull()
    .references(() => user.id),
  createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp({ withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
};

/* ---------- Trackers (PLAN §7 tracker engine) ---------- */
export const trackerDefinitions = pgTable(
  "tracker_definitions",
  {
    id: uuid().primaryKey().defaultRandom(),
    ...tenantColumns,
    presetKey: text(),
    name: text().notNull(),
    /** number | duration (minutes) | yes_no | rating (1-10) */
    type: text().notNull(),
    unit: text().notNull().default(""),
    /** sum | avg | latest — how a day's entries combine */
    aggregation: text().notNull(),
    goalValue: doublePrecision(),
    /** increase (reach at least) | decrease (stay at or under) */
    direction: text().notNull().default("increase"),
    /** daily | days | weekly */
    schedule: text().notNull().default("daily"),
    days: jsonb().$type<number[]>().notNull().default([]),
    quickAdd: jsonb().$type<number[]>().notNull().default([]),
    icon: text().notNull().default("target"),
    color: text().notNull().default("task"),
    category: text().notNull().default("custom"),
    sortOrder: integer().notNull().default(0),
    archivedAt: timestamp({ withTimezone: true }),
  },
  (t) => [index("tracker_definitions_workspace_idx").on(t.workspaceId)],
);

export const trackerEntries = pgTable(
  "tracker_entries",
  {
    id: uuid().primaryKey().defaultRandom(),
    ...tenantColumns,
    trackerId: uuid()
      .notNull()
      .references(() => trackerDefinitions.id, { onDelete: "cascade" }),
    value: doublePrecision().notNull(),
    occurredAt: timestamp({ withTimezone: true }).notNull(),
    endedAt: timestamp({ withTimezone: true }),
    /** The day this entry counts toward, in the user's timezone (sleep counts toward the wake day). */
    localDate: date({ mode: "string" }).notNull(),
    note: text(),
    /** manual | quick_log | voice | ai | import */
    source: text().notNull().default("manual"),
  },
  (t) => [index("tracker_entries_tracker_date_idx").on(t.trackerId, t.localDate)],
);

/* ---------- Game layer: XP ledger (PLAN §7 game rules) ---------- */
export const xpEvents = pgTable(
  "xp_events",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    amount: integer().notNull(),
    /** tracker_entry | goal_met | task_done | diary | streak | goal_step | goal_done | ... */
    sourceType: text().notNull(),
    sourceId: text().notNull(),
    localDate: date({ mode: "string" }).notNull(),
    createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    // One award per source: re-awarding is a no-op, reversing deletes the row.
    uniqueIndex("xp_events_source_uq").on(t.userId, t.sourceType, t.sourceId),
    index("xp_events_user_date_idx").on(t.userId, t.localDate),
  ],
);

/** Badges a user has earned. Kept for good once earned (PLAN §8: never expire, never taken away). */
export const userBadges = pgTable(
  "user_badges",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Key from the catalogue in apps/api/src/modules/progress/badges.ts */
    badge: text().notNull(),
    /** The user's local day the requirement was first met. */
    earnedOn: date({ mode: "string" }).notNull(),
    createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("user_badges_uq").on(t.userId, t.badge)],
);

/* ---------- Tasks (PLAN §7) ---------- */
export const taskLists = pgTable(
  "task_lists",
  {
    id: uuid().primaryKey().defaultRandom(),
    ...tenantColumns,
    name: text().notNull(),
    color: text().notNull().default("task"),
    sortOrder: integer().notNull().default(0),
  },
  (t) => [index("task_lists_workspace_idx").on(t.workspaceId)],
);

export type Subtask = { id: string; title: string; done: boolean };

export const tasks = pgTable(
  "tasks",
  {
    id: uuid().primaryKey().defaultRandom(),
    ...tenantColumns,
    /** null = Inbox */
    listId: uuid().references(() => taskLists.id, { onDelete: "set null" }),
    title: text().notNull(),
    notes: text(),
    dueDate: date({ mode: "string" }),
    /** "HH:MM", local time */
    dueTime: text(),
    /** 0 none, 1 high, 2 medium, 3 low */
    priority: integer().notNull().default(0),
    /** todo | doing | done */
    status: text().notNull().default("todo"),
    completedAt: timestamp({ withTimezone: true }),
    completedBy: uuid().references(() => user.id, { onDelete: "set null" }),
    assigneeId: uuid().references(() => user.id, { onDelete: "set null" }),
    /** RFC 5545 RRULE body, e.g. FREQ=WEEKLY;INTERVAL=2;BYDAY=MO */
    recurrence: text(),
    /** The next occurrence created when this recurring task was completed (so undo can remove it). */
    spawnedTaskId: uuid(),
    subtasks: jsonb().$type<Subtask[]>().notNull().default([]),
    sortOrder: integer().notNull().default(0),
  },
  (t) => [
    index("tasks_workspace_status_idx").on(t.workspaceId, t.status),
    index("tasks_workspace_due_idx").on(t.workspaceId, t.dueDate),
  ],
);

/* ---------- Notes (PLAN §7) ---------- */
export type TiptapDoc = { type: "doc"; content?: unknown[] };

export const notes = pgTable(
  "notes",
  {
    id: uuid().primaryKey().defaultRandom(),
    ...tenantColumns,
    title: text().notNull().default(""),
    /** Tiptap JSON. Never HTML: rendering stays in the editor, so stored content can't inject markup. */
    content: jsonb().$type<TiptapDoc>().notNull().default({ type: "doc", content: [] }),
    /** Plain text extracted on the server from `content`, for preview, search and word count. */
    bodyText: text().notNull().default(""),
    pinned: boolean().notNull().default(false),
    /**
     * End-to-end encrypted note. While locked, `content` stays an empty doc and `bodyText` empty, so previews,
     * word count and the search index below never hold anything from the body. The server can't read `cipher`.
     */
    locked: boolean().notNull().default(false),
    /** AES-GCM ciphertext of the Tiptap doc, base64. Null unless locked. */
    cipher: text(),
    /** AES-GCM nonce (12 bytes), base64. Null unless locked. */
    iv: text(),
    /** Which vault key version sealed it (note_vaults.keyVersion). Null unless locked. */
    keyVersion: integer(),
    lastEditedBy: uuid().references(() => user.id, { onDelete: "set null" }),
  },
  (t) => [
    // A locked note without its ciphertext would be unrecoverable data loss, so the database refuses it.
    check(
      "notes_locked_has_cipher",
      sql`${t.locked} = false OR (${t.cipher} IS NOT NULL AND ${t.iv} IS NOT NULL AND ${t.keyVersion} IS NOT NULL)`,
    ),
    index("notes_workspace_updated_idx").on(t.workspaceId, t.updatedAt),
    index("notes_search_idx").using("gin", sql`to_tsvector('simple', ${t.title} || ' ' || ${t.bodyText})`),
  ],
);

export const noteTags = pgTable(
  "note_tags",
  {
    id: uuid().primaryKey().defaultRandom(),
    ...tenantColumns,
    name: text().notNull(),
  },
  (t) => [uniqueIndex("note_tags_workspace_name_uq").on(t.workspaceId, sql`lower(${t.name})`)],
);

export const noteTagLinks = pgTable(
  "note_tag_links",
  {
    noteId: uuid()
      .notNull()
      .references(() => notes.id, { onDelete: "cascade" }),
    tagId: uuid()
      .notNull()
      .references(() => noteTags.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.noteId, t.tagId] }), index("note_tag_links_tag_idx").on(t.tagId)],
);

/* ---------- Diary (PLAN §7: one entry per day + mood, personal workspace only) ---------- */
export const diaryEntries = pgTable(
  "diary_entries",
  {
    id: uuid().primaryKey().defaultRandom(),
    ...tenantColumns,
    localDate: date({ mode: "string" }).notNull(),
    /** 1 Rough · 2 Low · 3 Okay · 4 Good · 5 Great. A mood on its own is a valid entry. */
    mood: integer(),
    content: jsonb().$type<TiptapDoc>().notNull().default({ type: "doc", content: [] }),
    bodyText: text().notNull().default(""),
    prompt: text(),
    tags: jsonb().$type<string[]>().notNull().default([]),
  },
  (t) => [
    uniqueIndex("diary_workspace_date_uq").on(t.workspaceId, t.localDate),
    index("diary_search_idx").using("gin", sql`to_tsvector('simple', ${t.bodyText})`),
  ],
);

/* ---------- Money (PLAN §7: accounts-based ledger; integer centavos; transfers never count as spending) ---------- */
const centavos = (name?: string) => (name ? bigint(name, { mode: "number" }) : bigint({ mode: "number" }));

export const moneyAccounts = pgTable(
  "money_accounts",
  {
    id: uuid().primaryKey().defaultRandom(),
    ...tenantColumns,
    name: text().notNull(),
    /** cash | ewallet | bank | savings | credit_card | bnpl | loan | other. Cards, BNPL and loans are liabilities. */
    kind: text().notNull(),
    institutionId: text(),
    institutionOther: text(),
    currency: text().notNull().default("PHP"),
    /** Signed balance at creation: negative for what you owe on a card or loan. */
    openingBalance: centavos().notNull().default(0),
    sortOrder: integer().notNull().default(0),
    archivedAt: timestamp({ withTimezone: true }),
  },
  (t) => [index("money_accounts_ws_idx").on(t.workspaceId)],
);

export const moneyCategories = pgTable(
  "money_categories",
  {
    id: uuid().primaryKey().defaultRandom(),
    ...tenantColumns,
    name: text().notNull(),
    kind: text().notNull(), // expense | income
    parentId: uuid(),
    color: text(),
    sortOrder: integer().notNull().default(0),
    archivedAt: timestamp({ withTimezone: true }),
  },
  (t) => [uniqueIndex("money_categories_ws_name_uq").on(t.workspaceId, t.kind, sql`lower(${t.name})`)],
);

export const moneyTransactions = pgTable(
  "money_transactions",
  {
    id: uuid().primaryKey().defaultRandom(),
    ...tenantColumns,
    type: text().notNull(), // expense | income | transfer
    /** Always positive, in the account's currency; the type says which way it moves. */
    amount: centavos().notNull(),
    /** The same amount in pesos at the rate on the day it was recorded, so totals add up across currencies. */
    /** Null on rows written before currencies (or outside the app): read as `amount`, which is in pesos. */
    baseAmount: centavos(),
    /** Transfers between currencies: what arrived in the other account, in its currency. */
    toAmount: centavos(),
    accountId: uuid()
      .notNull()
      .references(() => moneyAccounts.id, { onDelete: "cascade" }),
    toAccountId: uuid().references(() => moneyAccounts.id, { onDelete: "cascade" }),
    categoryId: uuid().references(() => moneyCategories.id, { onDelete: "set null" }),
    occurredOn: date({ mode: "string" }).notNull(),
    payee: text(),
    note: text(),
    /** Shared workspaces: who paid. Defaults to whoever recorded it. */
    paidBy: uuid().references(() => user.id, { onDelete: "set null" }),
    /** Where it came from: manual | bill | loan | debt | goal (and the id there). */
    source: text().notNull().default("manual"),
    sourceRef: text(),
    deletedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    index("money_tx_ws_date_idx").on(t.workspaceId, t.occurredOn, t.createdAt),
    index("money_tx_account_idx").on(t.accountId),
    index("money_tx_to_account_idx").on(t.toAccountId),
  ],
);

export const moneyBudgets = pgTable(
  "money_budgets",
  {
    id: uuid().primaryKey().defaultRandom(),
    ...tenantColumns,
    categoryId: uuid()
      .notNull()
      .references(() => moneyCategories.id, { onDelete: "cascade" }),
    monthlyLimit: centavos().notNull(),
    alertAt80: boolean().notNull().default(true),
  },
  (t) => [uniqueIndex("money_budgets_ws_cat_uq").on(t.workspaceId, t.categoryId)],
);

/** Exchange rates from the daily reference feed: pesos for one unit of each currency. Shared by everyone. */
export const fxRates = pgTable("fx_rates", {
  code: text().primaryKey(),
  phpPerUnit: doublePrecision().notNull(),
  /** The day the rates were published. */
  rateDate: date({ mode: "string" }).notNull(),
  fetchedAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
});

/** A rate the user set themselves, used instead of the feed (and the only rate for currencies it lacks). */
export const moneyFxOverrides = pgTable(
  "money_fx_overrides",
  {
    workspaceId: uuid()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    code: text().notNull(),
    phpPerUnit: doublePrecision().notNull(),
    updatedAt: timestamp({ withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.code] })],
);

/** How money totals are shown in a workspace: each currency on its own (default), or all in one currency. */
export const moneyPrefs = pgTable("money_prefs", {
  workspaceId: uuid()
    .primaryKey()
    .references(() => organization.id, { onDelete: "cascade" }),
  /** "separate" or "convert". */
  totals: text().notNull().default("separate"),
  /** The currency everything is shown in when `totals` is "convert". */
  currency: text().notNull().default("PHP"),
  updatedAt: timestamp({ withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

/**
 * Recurring bills and recurring income: a usual amount; confirming one writes the real expense (or income) and
 * moves to the next date.
 */
export const moneyBills = pgTable(
  "money_bills",
  {
    id: uuid().primaryKey().defaultRandom(),
    ...tenantColumns,
    name: text().notNull(),
    /** "expense" for a bill you pay, "income" for money that comes in on a schedule (salary, allowance). */
    type: text().notNull().default("expense"),
    /** Income can be paid in another currency (a US$ or S$ salary); amount is in its smallest unit. Bills: PHP. */
    currency: text().notNull().default("PHP"),
    amount: centavos().notNull(),
    recurrence: text().notNull(),
    /** Null once a bill has no more occurrences. */
    nextDue: date({ mode: "string" }),
    /** When recurrence is "CUSTOM": the picked due dates (uneven loan schedules). */
    dueDates: date({ mode: "string" }).array(),
    accountId: uuid().references(() => moneyAccounts.id, { onDelete: "set null" }),
    /** A loan or card account this bill pays down: paying moves the money there instead of spending it. */
    payToAccountId: uuid().references(() => moneyAccounts.id, { onDelete: "set null" }),
    categoryId: uuid().references(() => moneyCategories.id, { onDelete: "set null" }),
    archivedAt: timestamp({ withTimezone: true }),
  },
  (t) => [index("money_bills_ws_due_idx").on(t.workspaceId, t.nextDue)],
);

/** Fixed-payment loans. The schedule is computed; payments are expense transactions (source = loan). */
export const moneyLoans = pgTable(
  "money_loans",
  {
    id: uuid().primaryKey().defaultRandom(),
    ...tenantColumns,
    name: text().notNull(),
    institutionId: text(),
    institutionOther: text(),
    principal: centavos().notNull(),
    /** Annual interest in basis points: 1050 = 10.50%. */
    annualRateBp: integer().notNull(),
    termMonths: integer().notNull(),
    firstDue: date({ mode: "string" }).notNull(),
    accountId: uuid().references(() => moneyAccounts.id, { onDelete: "set null" }),
    /** The loan account this plan pays down; its balance is then what's owed, not the computed schedule. */
    payToAccountId: uuid().references(() => moneyAccounts.id, { onDelete: "set null" }),
    archivedAt: timestamp({ withTimezone: true }),
  },
  (t) => [index("money_loans_ws_idx").on(t.workspaceId)],
);

/** Money between you and another person. Not income or spending; part payments shrink it. */
export const moneyDebts = pgTable(
  "money_debts",
  {
    id: uuid().primaryKey().defaultRandom(),
    ...tenantColumns,
    person: text().notNull(),
    /** they_owe | i_owe */
    direction: text().notNull(),
    total: centavos().notNull(),
    note: text(),
    startedOn: date({ mode: "string" }).notNull(),
    settledAt: timestamp({ withTimezone: true }),
  },
  (t) => [index("money_debts_ws_idx").on(t.workspaceId)],
);

export const moneyDebtPayments = pgTable(
  "money_debt_payments",
  {
    id: uuid().primaryKey().defaultRandom(),
    ...tenantColumns,
    debtId: uuid()
      .notNull()
      .references(() => moneyDebts.id, { onDelete: "cascade" }),
    amount: centavos().notNull(),
    paidOn: date({ mode: "string" }).notNull(),
    /** The ledger entry when the money moved through one of your accounts. */
    transactionId: uuid().references(() => moneyTransactions.id, { onDelete: "set null" }),
  },
  (t) => [index("money_debt_payments_debt_idx").on(t.debtId)],
);

/** Savings goals: progress follows a linked account's balance, or manual contributions. */
export const moneySavingsGoals = pgTable(
  "money_savings_goals",
  {
    id: uuid().primaryKey().defaultRandom(),
    ...tenantColumns,
    name: text().notNull(),
    target: centavos().notNull(),
    targetDate: date({ mode: "string" }),
    accountId: uuid().references(() => moneyAccounts.id, { onDelete: "set null" }),
    archivedAt: timestamp({ withTimezone: true }),
  },
  (t) => [index("money_savings_ws_idx").on(t.workspaceId)],
);

export const moneySavingsContributions = pgTable(
  "money_savings_contributions",
  {
    id: uuid().primaryKey().defaultRandom(),
    ...tenantColumns,
    goalId: uuid()
      .notNull()
      .references(() => moneySavingsGoals.id, { onDelete: "cascade" }),
    /** Signed: a withdrawal is negative. */
    amount: bigint({ mode: "number" }).notNull(),
    madeOn: date({ mode: "string" }).notNull(),
  },
  (t) => [index("money_savings_contrib_goal_idx").on(t.goalId)],
);

/* ---------- Food (PLAN §7 Nutrition: every food records its data source; no fabricated values) ---------- */
export const foodItems = pgTable(
  "food_items",
  {
    id: uuid().primaryKey().defaultRandom(),
    /** null = shared reference data (a public dataset); otherwise the owner's personal workspace. */
    workspaceId: uuid().references(() => organization.id, { onDelete: "cascade" }),
    createdBy: uuid().references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp({ withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
    name: text().notNull(),
    /** The dataset's own description, kept beside the display name. */
    sourceName: text(),
    brand: text(),
    /** usda | off (Open Food Facts) | user */
    source: text().notNull(),
    /** FoodData Central fdc_id, or a barcode. */
    sourceRef: text(),
    /**
     * Photo of the food: an Open Food Facts front-of-pack image URL (CC BY-SA, credited on screen). Built-in USDA
     * foods use bundled photos looked up by fdc_id, so this stays null for them.
     */
    imageUrl: text(),
    /** per_100g: values are per 100 g and portions carry grams | per_serving: values are per servingLabel */
    basis: text().notNull().default("per_100g"),
    servingLabel: text(),
    kcal: doublePrecision().notNull(),
    /** null = not known (never 0 for unknown). */
    protein: doublePrecision(),
    carbs: doublePrecision(),
    fat: doublePrecision(),
    fiber: doublePrecision(),
    archivedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    index("food_items_ws_idx").on(t.workspaceId),
    uniqueIndex("food_items_source_ref_uq")
      .on(t.source, t.sourceRef)
      .where(sql`${t.workspaceId} is null and ${t.sourceRef} is not null`),
    index("food_items_name_idx").using("gin", sql`to_tsvector('simple', ${t.name})`),
  ],
);

export const foodPortions = pgTable(
  "food_portions",
  {
    id: uuid().primaryKey().defaultRandom(),
    foodId: uuid()
      .notNull()
      .references(() => foodItems.id, { onDelete: "cascade" }),
    /** "1 cup", "1 large" — from the dataset, never invented. */
    label: text().notNull(),
    grams: doublePrecision().notNull(),
    sortOrder: integer().notNull().default(0),
  },
  (t) => [uniqueIndex("food_portions_food_label_uq").on(t.foodId, t.label)],
);

export const foodLogs = pgTable(
  "food_logs",
  {
    id: uuid().primaryKey().defaultRandom(),
    ...tenantColumns,
    localDate: date({ mode: "string" }).notNull(),
    /** breakfast | lunch | dinner | snack */
    meal: text().notNull(),
    foodId: uuid().references(() => foodItems.id, { onDelete: "set null" }),
    /** The dataset portion used, so "log again" repeats it exactly. */
    portionId: uuid().references(() => foodPortions.id, { onDelete: "set null" }),
    /** Snapshot, so editing or deleting a food never rewrites past days. */
    name: text().notNull(),
    source: text().notNull(),
    quantity: doublePrecision().notNull(),
    /** "1 cup", "g", "1 serving (1 bowl)" */
    unitLabel: text().notNull(),
    grams: doublePrecision(),
    kcal: doublePrecision().notNull(),
    protein: doublePrecision(),
    carbs: doublePrecision(),
    fat: doublePrecision(),
    deletedAt: timestamp({ withTimezone: true }),
  },
  (t) => [index("food_logs_ws_date_idx").on(t.workspaceId, t.localDate)],
);

export const foodSettings = pgTable("food_settings", {
  workspaceId: uuid()
    .primaryKey()
    .references(() => organization.id, { onDelete: "cascade" }),
  calorieGoal: integer(),
  proteinGoal: integer(),
  carbsGoal: integer(),
  fatGoal: integer(),
  /** Calories a day that keep weight steady; the calorie balance compares what was eaten with it. */
  maintenanceKcal: integer(),
  /** What the maintenance estimate was worked out from, so it can be redone when weight changes. */
  bodyProfile: jsonb().$type<{ sex: "female" | "male"; birthYear: number; heightCm: number; activity: string }>(),
  updatedAt: timestamp({ withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

/** A group of items logged together often ("Usual breakfast"). Items are snapshots, like log rows. */
export const foodSavedMeals = pgTable(
  "food_saved_meals",
  {
    id: uuid().primaryKey().defaultRandom(),
    ...tenantColumns,
    name: text().notNull(),
  },
  (t) => [index("food_saved_meals_ws_idx").on(t.workspaceId)],
);

export const foodSavedMealItems = pgTable("food_saved_meal_items", {
  id: uuid().primaryKey().defaultRandom(),
  savedMealId: uuid()
    .notNull()
    .references(() => foodSavedMeals.id, { onDelete: "cascade" }),
  sortOrder: integer().notNull().default(0),
  foodId: uuid().references(() => foodItems.id, { onDelete: "set null" }),
  portionId: uuid().references(() => foodPortions.id, { onDelete: "set null" }),
  name: text().notNull(),
  source: text().notNull(),
  quantity: doublePrecision().notNull(),
  unitLabel: text().notNull(),
  grams: doublePrecision(),
  kcal: doublePrecision().notNull(),
  protein: doublePrecision(),
  carbs: doublePrecision(),
  fat: doublePrecision(),
});

/* ---------- Year goals (PLAN §7 year goals): a checklist of steps; linked steps tick themselves ---------- */
export const goals = pgTable(
  "goals",
  {
    id: uuid().primaryKey().defaultRandom(),
    ...tenantColumns,
    title: text().notNull(),
    why: text(),
    /** small | medium | big — sets the finishing bonus */
    size: text().notNull(),
    startDate: date({ mode: "string" }).notNull(),
    dueDate: date({ mode: "string" }).notNull(),
    /** active | done | paused | dropped. done is derived from the steps; pausing and dropping are neutral. */
    status: text().notNull().default("active"),
    statusOn: date({ mode: "string" }),
    /** Who finished it (ticked the last step); the bonus goes to them. */
    doneBy: uuid().references(() => user.id, { onDelete: "set null" }),
  },
  (t) => [index("goals_ws_due_idx").on(t.workspaceId, t.dueDate)],
);

export const goalSteps = pgTable(
  "goal_steps",
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    goalId: uuid()
      .notNull()
      .references(() => goals.id, { onDelete: "cascade" }),
    title: text().notNull(),
    sortOrder: integer().notNull().default(0),
    dueDate: date({ mode: "string" }),
    /** tracker | savings, or null for a step ticked by hand. No FK: it points at different tables. */
    linkType: text(),
    linkId: uuid(),
    /** In the tracker's unit, or centavos for savings. */
    targetValue: doublePrecision(),
    doneAt: timestamp({ withTimezone: true }),
    doneOn: date({ mode: "string" }),
    doneBy: uuid().references(() => user.id, { onDelete: "set null" }),
    /** Ticked itself from a linked number. */
    auto: boolean().notNull().default(false),
    createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("goal_steps_goal_idx").on(t.goalId), index("goal_steps_link_idx").on(t.linkType, t.linkId)],
);

/* ---------- Calendar ---------- */

/** In-app events. Repeating events store one row with an RRULE; occurrences are expanded per request. */
export const calendarEvents = pgTable(
  "calendar_events",
  {
    id: uuid().primaryKey().defaultRandom(),
    ...tenantColumns,
    title: text().notNull(),
    notes: text(),
    location: text(),
    startDate: date({ mode: "string" }).notNull(),
    /** Inclusive last day of a multi-day all-day event; null = one day. */
    endDate: date({ mode: "string" }),
    allDay: boolean().notNull().default(true),
    /** "HH:MM", local time */
    startTime: text(),
    endTime: text(),
    /** RFC 5545 RRULE body */
    recurrence: text(),
    /** Occurrences removed from a repeating event ("delete this day only"). */
    skipDates: jsonb().$type<string[]>().notNull().default([]),
    /** One label such as "Salary" or "Birthday"; it colours the event and filters the calendar. */
    tag: text(),
  },
  (t) => [index("calendar_events_ws_start_idx").on(t.workspaceId, t.startDate)],
);

/* ---------- Reminders and notifications (PLAN §1b web notifications) ---------- */

/** A reminder belongs to the person who set it; only they are notified. Offsets, not times, so it follows edits. */
export const reminders = pgTable(
  "reminders",
  {
    id: uuid().primaryKey().defaultRandom(),
    ...tenantColumns,
    /** task | tracker */
    kind: text().notNull(),
    targetId: uuid().notNull(),
    /** Task: minutes before it's due (date-only tasks count from 9:00 AM on the day). */
    offsetMinutes: integer(),
    /** Tracker: time of day "HH:MM" in the owner's timezone. */
    time: text(),
    /** Tracker: weekdays 0-6 (Sunday 0); empty means every day. */
    days: jsonb().$type<number[]>().notNull().default([]),
    /** Tracker: skip when today's goal is already met (or, with no goal, something was logged). */
    onlyIfNotDone: boolean().notNull().default(true),
  },
  (t) => [index("reminders_target_idx").on(t.kind, t.targetId), index("reminders_owner_idx").on(t.createdBy)],
);

/** The in-app list behind the bell. One row per occurrence: the unique key makes sending idempotent. */
export const notifications = pgTable(
  "notifications",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    workspaceId: uuid().references(() => organization.id, { onDelete: "cascade" }),
    /** reminder | bill | test */
    kind: text().notNull(),
    title: text().notNull(),
    body: text().notNull().default(""),
    /** Same-origin path to open, e.g. /tasks?task=… */
    url: text().notNull().default("/today"),
    occurrenceKey: text().notNull(),
    fireAt: timestamp({ withTimezone: true }).notNull(),
    pushedAt: timestamp({ withTimezone: true }),
    readAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("notifications_occurrence_uq").on(t.userId, t.occurrenceKey),
    index("notifications_user_idx").on(t.userId, t.createdAt),
  ],
);

/** One per browser that allowed push. */
export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** The sign-in it was made under: signing out (or the session expiring) stops delivery and removes it. */
    sessionId: uuid().references(() => session.id, { onDelete: "cascade" }),
    endpoint: text().notNull(),
    p256dh: text().notNull(),
    auth: text().notNull(),
    /** "Chrome on macOS", shown in Settings. */
    label: text().notNull().default(""),
    createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
    lastSuccessAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    uniqueIndex("push_subscriptions_endpoint_uq").on(t.endpoint),
    index("push_subscriptions_user_idx").on(t.userId),
  ],
);

/** What a person wants sent, and when to hold it. Missing row = defaults. */
export const notificationSettings = pgTable("notification_settings", {
  userId: uuid()
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  reminders: boolean().notNull().default(true),
  bills: boolean().notNull().default(true),
  /** Push and bell for calendar events: 30 minutes before a timed one, 9:00 AM on the day for all-day. */
  events: boolean().notNull().default(true),
  /** One morning email with the day's events and bills, only on days that have any. */
  emailDigest: boolean().notNull().default(true),
  /** Local date of the last morning email, so each day sends at most one. */
  digestSentOn: date({ mode: "string" }),
  quietEnabled: boolean().notNull().default(true),
  quietFrom: text().notNull().default("22:00"),
  quietTo: text().notNull().default("07:00"),
  updatedAt: timestamp({ withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

/** Per-person choices that follow them to every device. Missing row = defaults. */
export const userPreferences = pgTable("user_preferences", {
  userId: uuid()
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  /** light | dark | system */
  theme: text().notNull().default("system"),
  /** XP, levels, streak chip and badges. Off hides them; progress keeps counting. */
  showXp: boolean().notNull().default(true),
  /** Confetti on finished goals and level ups (reduced motion always wins). */
  celebrations: boolean().notNull().default(true),
  /** Modules left out of the sidebar (onboarding "What will you keep track of?", Settings → Appearance). */
  hiddenModules: text().array().notNull().default([]),
  /** When onboarding was finished or skipped. Null: show onboarding on the next visit. */
  onboardedAt: timestamp({ withTimezone: true }),
  /**
   * Quick log may send hard entries and receipt photos to Gemini (Google's free tier, which may use and review
   * them). Off by default; only the person can turn it on, after reading that warning.
   */
  aiAssist: boolean().notNull().default(false),
  /** When aiAssist was last turned on, as a record that the warning was shown and accepted. */
  aiAssistOn: timestamp({ withTimezone: true }),
  /** When locked notes lock again: 1m | 5m | 15m of idle time, or blur (as soon as the tab is hidden). */
  notesAutoLock: text().notNull().default("5m"),
  /** The Diary asks for a fingerprint (or the vault passphrase) each time it is opened. Off by default. */
  diaryLock: boolean().notNull().default(false),
  updatedAt: timestamp({ withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

/**
 * A person's own Gemini API key for the Quick log helper. Encrypted with AES-256-GCM under AI_KEY_SECRET (a
 * server secret that is never in the database), bound to the user id, so a database copy alone can't use it.
 * The API never returns the key, only its last four characters.
 */
export const userAiKeys = pgTable("user_ai_keys", {
  userId: uuid()
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  /** gemini (the only one for now) */
  provider: text().notNull().default("gemini"),
  /** "v1.<iv>.<tag>.<ciphertext>", base64url parts. */
  secret: text().notNull(),
  last4: text().notNull(),
  /** ok | invalid (Google refused it later; the person needs to add a new one) */
  status: text().notNull().default("ok"),
  verifiedAt: timestamp({ withTimezone: true }).notNull(),
  createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp({ withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

/**
 * One row per person for locked notes. Holds only wrapped keys: the notes key is wrapped by a key derived from
 * the passphrase (and, optionally, from a recovery phrase), in the browser. The server never sees either secret
 * or the notes key, so it can't open a locked note; losing both the passphrase and the phrase loses the notes.
 */
export const noteVaults = pgTable("note_vaults", {
  userId: uuid()
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  /** argon2id | pbkdf2-sha256 (the fallback where Argon2 can't run) */
  kdf: text().notNull(),
  /** Cost settings for the kdf, so they can be raised later without breaking old vaults. */
  kdfParams: jsonb().$type<Record<string, unknown>>().notNull(),
  salt: text().notNull(),
  wrappedByPassphrase: text().notNull(),
  /** Null when recovery was skipped. */
  recoverySalt: text(),
  wrappedByRecovery: text(),
  keyVersion: integer().notNull().default(1),
  recoveryCreatedAt: timestamp({ withTimezone: true }),
  createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp({ withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

/**
 * One row per device that can unlock the vault with a fingerprint or face (a WebAuthn passkey with the PRF
 * extension). The notes key is wrapped, in the browser, by a key the authenticator derives from `prfSalt`; the
 * server stores only that wrapped copy and can't open it. Removing a row removes that device's unlock.
 */
export const noteVaultPasskeys = pgTable(
  "note_vault_passkeys",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => noteVaults.userId, { onDelete: "cascade" }),
    /** The WebAuthn credential id, base64url. Unique across all people. */
    credentialId: text().notNull().unique(),
    /** What the person calls this device, e.g. "Pixel 8". */
    name: text().notNull(),
    /** Base64 of the 32-byte salt fed to the PRF extension for this credential. */
    prfSalt: text().notNull(),
    /** The notes key wrapped by the PRF-derived key (base64). */
    wrappedByPasskey: text().notNull(),
    keyVersion: integer().notNull(),
    /** usb | nfc | ble | internal | hybrid | smart-card, as reported when the passkey was created. */
    transports: text().array().notNull().default([]),
    createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
    /** Null until it has unlocked the vault at least once. */
    lastUsedAt: timestamp({ withTimezone: true }),
  },
  (t) => [index("note_vault_passkeys_user_idx").on(t.userId)],
);

/* ---------- Files (photos and PDFs on notes, diary and tasks; avatars; workspace images) ---------- */
/**
 * One row per stored file. The bytes live in private Blob storage (local disk in development) under `pathname`,
 * which is random and never holds the original name. Files are only ever served through /api/files/:id after an
 * access check, so a pathname on its own is useless.
 */
export const files = pgTable(
  "files",
  {
    id: uuid().primaryKey().defaultRandom(),
    /** Null for a personal avatar (it follows the person, not a workspace). */
    workspaceId: uuid().references(() => organization.id, { onDelete: "cascade" }),
    createdBy: uuid()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
    /** attachment | avatar | workspace_image */
    purpose: text().notNull(),
    /** For attachments: note | diary | task, and that row's id. */
    targetType: text(),
    targetId: uuid(),
    pathname: text().notNull(),
    /** Checked from the file's first bytes on upload: image/jpeg, image/png, image/webp or application/pdf. */
    contentType: text().notNull(),
    size: integer().notNull(),
    /** Display name, cleaned (no path, no control characters). */
    name: text().notNull(),
    width: integer(),
    height: integer(),
  },
  (t) => [
    index("files_target_idx").on(t.workspaceId, t.targetType, t.targetId),
    index("files_created_by_idx").on(t.createdBy),
  ],
);
