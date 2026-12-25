// Gawi domain tables. Every tenant table spreads `tenantColumns` (PLAN §5).

import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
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
import { organization, user } from "./auth.ts";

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
    lastEditedBy: uuid().references(() => user.id, { onDelete: "set null" }),
  },
  (t) => [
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
    /** Always positive; the type says which way it moves. */
    amount: centavos().notNull(),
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

/** Recurring bills: a usual amount; paying one writes the real expense and moves to the next due date. */
export const moneyBills = pgTable(
  "money_bills",
  {
    id: uuid().primaryKey().defaultRandom(),
    ...tenantColumns,
    name: text().notNull(),
    amount: centavos().notNull(),
    recurrence: text().notNull(),
    /** Null once a bill has no more occurrences. */
    nextDue: date({ mode: "string" }),
    accountId: uuid().references(() => moneyAccounts.id, { onDelete: "set null" }),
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
