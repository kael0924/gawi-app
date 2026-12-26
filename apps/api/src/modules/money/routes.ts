import {
  accountInput,
  accountUpdate,
  billInput,
  billPay,
  billUpdate,
  budgetInput,
  budgetUpdate,
  categoryInput,
  debtInput,
  debtPayment,
  debtUpdate,
  fxOverrideInput,
  INSTITUTIONS,
  idParam,
  loanInput,
  loanPay,
  loanUpdate,
  moneyPrefsInput,
  monthQuery,
  savingsContribution,
  savingsInput,
  savingsUpdate,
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
import * as plans from "./plans.ts";
import * as svc from "./service.ts";

// Money lives in personal and shared workspaces; viewers read, members and up write.
const read = requireWorkspace();
const write = requireWorkspace({ minRole: "member" });

export const moneyRoutes = new Hono<AppEnv>()
  .put("/prefs", write, v("json", moneyPrefsInput), async (c) =>
    c.json(await svc.savePrefs(ctxOf(c), c.req.valid("json"))),
  )
  .get("/rates", read, async (c) => c.json(await svc.listRates(ctxOf(c))))
  .put("/rates", write, v("json", fxOverrideInput), async (c) =>
    c.json(await svc.saveRate(ctxOf(c), c.req.valid("json"))),
  )
  .get("/overview", read, v("query", monthQuery), async (c) => {
    const ctx = ctxOf(c);
    const [ov, upcoming] = await Promise.all([svc.overview(ctx, c.req.valid("query").month), plans.upcoming(ctx)]);
    return c.json({ ...ov, upcoming });
  })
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
  })
  // Bills
  .get("/bills", read, async (c) => c.json(await plans.listBills(ctxOf(c))))
  .post("/bills", write, v("json", billInput), async (c) =>
    c.json(await plans.createBill(ctxOf(c), c.req.valid("json")), 201),
  )
  .patch("/bills/:id", write, v("param", idParam), v("json", billUpdate), async (c) => {
    const b = await plans.updateBill(ctxOf(c), c.req.valid("param").id, c.req.valid("json"));
    if (!b) throw notFound("Bill not found");
    return c.json(b);
  })
  .delete("/bills/:id", write, v("param", idParam), async (c) => {
    if (!(await plans.deleteBill(ctxOf(c), c.req.valid("param").id))) throw notFound("Bill not found");
    return c.body(null, 204);
  })
  .post("/bills/:id/pay", write, v("param", idParam), v("json", billPay), async (c) => {
    const r = await plans.payBill(ctxOf(c), c.req.valid("param").id, c.req.valid("json"));
    if (!r) throw notFound("Bill not found");
    return c.json(r, 201);
  })
  .post("/bills/:id/skip", write, v("param", idParam), async (c) => {
    const b = await plans.skipBill(ctxOf(c), c.req.valid("param").id);
    if (!b) throw notFound("Bill not found");
    return c.json(b);
  })
  // Loans
  .get("/loans", read, async (c) => c.json(await plans.listLoans(ctxOf(c))))
  .get("/loans/:id", read, v("param", idParam), async (c) => {
    const [l] = await plans.listLoans(ctxOf(c), c.req.valid("param").id);
    if (!l) throw notFound("Loan not found");
    return c.json(l);
  })
  .post("/loans", write, v("json", loanInput), async (c) =>
    c.json(await plans.createLoan(ctxOf(c), c.req.valid("json")), 201),
  )
  .patch("/loans/:id", write, v("param", idParam), v("json", loanUpdate), async (c) => {
    const l = await plans.updateLoan(ctxOf(c), c.req.valid("param").id, c.req.valid("json"));
    if (!l) throw notFound("Loan not found");
    return c.json(l);
  })
  .delete("/loans/:id", write, v("param", idParam), async (c) => {
    if (!(await plans.deleteLoan(ctxOf(c), c.req.valid("param").id))) throw notFound("Loan not found");
    return c.body(null, 204);
  })
  .post("/loans/:id/pay", write, v("param", idParam), v("json", loanPay), async (c) => {
    const r = await plans.payLoan(ctxOf(c), c.req.valid("param").id, c.req.valid("json"));
    if (!r) throw notFound("Loan not found");
    return c.json(r, 201);
  })
  // Debts
  .get("/debts", read, async (c) => c.json(await plans.listDebts(ctxOf(c))))
  .post("/debts", write, v("json", debtInput), async (c) =>
    c.json(await plans.createDebt(ctxOf(c), c.req.valid("json")), 201),
  )
  .patch("/debts/:id", write, v("param", idParam), v("json", debtUpdate), async (c) => {
    const d = await plans.updateDebt(ctxOf(c), c.req.valid("param").id, c.req.valid("json"));
    if (!d) throw notFound("Debt not found");
    return c.json(d);
  })
  .delete("/debts/:id", write, v("param", idParam), async (c) => {
    if (!(await plans.deleteDebt(ctxOf(c), c.req.valid("param").id))) throw notFound("Debt not found");
    return c.body(null, 204);
  })
  .post("/debts/:id/payments", write, v("param", idParam), v("json", debtPayment), async (c) => {
    const r = await plans.addDebtPayment(ctxOf(c), c.req.valid("param").id, c.req.valid("json"));
    if (!r) throw notFound("Debt not found");
    return c.json(r, 201);
  })
  .delete(
    "/debts/:id/payments/:paymentId",
    write,
    v("param", z.object({ id: z.uuid(), paymentId: z.uuid() })),
    async (c) => {
      const { id, paymentId } = c.req.valid("param");
      if (!(await plans.deleteDebtPayment(ctxOf(c), id, paymentId))) throw notFound("Payment not found");
      return c.body(null, 204);
    },
  )
  // Savings goals
  .get("/savings", read, async (c) => c.json(await plans.listSavings(ctxOf(c))))
  .post("/savings", write, v("json", savingsInput), async (c) =>
    c.json(await plans.createSavings(ctxOf(c), c.req.valid("json")), 201),
  )
  .patch("/savings/:id", write, v("param", idParam), v("json", savingsUpdate), async (c) => {
    const g = await plans.updateSavings(ctxOf(c), c.req.valid("param").id, c.req.valid("json"));
    if (!g) throw notFound("Goal not found");
    return c.json(g);
  })
  .delete("/savings/:id", write, v("param", idParam), async (c) => {
    if (!(await plans.deleteSavings(ctxOf(c), c.req.valid("param").id))) throw notFound("Goal not found");
    return c.body(null, 204);
  })
  .post("/savings/:id/contributions", write, v("param", idParam), v("json", savingsContribution), async (c) => {
    const r = await plans.addContribution(ctxOf(c), c.req.valid("param").id, c.req.valid("json"));
    if (!r) throw notFound("Goal not found");
    return c.json(r, 201);
  });
