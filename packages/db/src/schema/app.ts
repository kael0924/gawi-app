// Gawi domain tables. Every tenant table spreads `tenantColumns` (PLAN §5).
import { timestamp, uuid } from "drizzle-orm/pg-core";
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
