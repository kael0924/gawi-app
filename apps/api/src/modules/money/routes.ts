import {
  accountInput,
  accountUpdate,
  budgetInput,
  budgetUpdate,
  categoryInput,
  INSTITUTIONS,
  idParam,
  monthQuery,
  transactionInput,
  transactionQuery,
  transactionUpdate,
} from "@gawi/validation";
import { Hono } from "hono";
import { z } from "zod";
import { ctxOf, notFound } from "../../lib/ctx.ts";
import { v } from "../../lib/validate.ts";
import { requireWorkspace } from "../../middleware/auth.ts";
import type { AppEnv } from "../../types.ts";
import * as svc from "./service.ts";

// Money lives in personal and shared workspaces; viewers read, members and up write.
const read = requireWorkspace();
const write = requireWorkspace({ minRole: "member" });

export const moneyRoutes = new Hono<AppEnv>()
  .get("/overview", read, v("query", monthQuery), async (c) =>
    c.json(await svc.overview(ctxOf(c), c.req.valid("query").month)),
  )
  .get("/institutions", read, v("query", z.object({ q: z.string().max(60).optional() })), (c) => {
    const q = c.req.valid("query").q?.trim().toLowerCase();
    const list = q
      ? INSTITUTIONS.filter((i) => [i.name, i.short, ...i.aliases].some((s) => s.toLowerCase().includes(q)))
      : INSTITUTIONS;
    return c.json(list);
  })
  // Accounts
  .get("/accounts", read, v("query", z.object({ archived: z.enum(["1", "0"]).optional() })), async (c) =>
    c.json(await svc.listAccounts(ctxOf(c), { includeArchived: c.req.valid("query").archived === "1" })),
  )
  .post("/accounts", write, v("json", accountInput), async (c) =>
    c.json(await svc.createAccount(ctxOf(c), c.req.valid("json")), 201),
  )
  .patch("/accounts/:id", write, v("param", idParam), v("json", accountUpdate), async (c) => {
    const a = await svc.updateAccount(ctxOf(c), c.req.valid("param").id, c.req.valid("json"));
    if (!a) throw notFound("Account not found");
    return c.json(a);
  })
  .delete("/accounts/:id", write, v("param", idParam), async (c) => {
    if (!(await svc.deleteAccount(ctxOf(c), c.req.valid("param").id))) throw notFound("Account not found");
    return c.body(null, 204);
  })
  // Categories
  .get("/categories", read, async (c) => c.json(await svc.listCategories(ctxOf(c))))
  .post("/categories", write, v("json", categoryInput), async (c) =>
    c.json(await svc.createCategory(ctxOf(c), c.req.valid("json")), 201),
  )
  // Transactions
  .get("/transactions", read, v("query", transactionQuery), async (c) =>
    c.json(await svc.listTransactions(ctxOf(c), c.req.valid("query"))),
  )
  .post("/transactions", write, v("json", transactionInput), async (c) =>
    c.json(await svc.createTransaction(ctxOf(c), c.req.valid("json")), 201),
  )
  .patch("/transactions/:id", write, v("param", idParam), v("json", transactionUpdate), async (c) => {
    const t = await svc.updateTransaction(ctxOf(c), c.req.valid("param").id, c.req.valid("json"));
    if (!t) throw notFound("Transaction not found");
    return c.json(t);
  })
  .delete("/transactions/:id", write, v("param", idParam), async (c) => {
    if (!(await svc.deleteTransaction(ctxOf(c), c.req.valid("param").id))) throw notFound("Transaction not found");
    return c.body(null, 204);
  })
  .post("/transactions/:id/restore", write, v("param", idParam), async (c) => {
    const t = await svc.restoreTransaction(ctxOf(c), c.req.valid("param").id);
    if (!t) throw notFound("Transaction not found");
    return c.json(t);
  })
  // Budgets
  .get("/budgets", read, v("query", monthQuery), async (c) => {
    const ctx = ctxOf(c);
    return c.json(await svc.listBudgets(ctx, c.req.valid("query").month ?? ctx.today.slice(0, 7)));
  })
  .post("/budgets", write, v("json", budgetInput), async (c) =>
    c.json(await svc.createBudget(ctxOf(c), c.req.valid("json")), 201),
  )
  .patch("/budgets/:id", write, v("param", idParam), v("json", budgetUpdate), async (c) => {
    const b = await svc.updateBudget(ctxOf(c), c.req.valid("param").id, c.req.valid("json"));
    if (!b) throw notFound("Budget not found");
    return c.json(b);
  })
  .delete("/budgets/:id", write, v("param", idParam), async (c) => {
    if (!(await svc.deleteBudget(ctxOf(c), c.req.valid("param").id))) throw notFound("Budget not found");
    return c.body(null, 204);
  });
