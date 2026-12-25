import { eq, schema } from "@gawi/db";
import { afterAll, describe, expect, it } from "vitest";
import { localDateOf } from "../src/lib/dates.ts";
import { req, setupApp, signUpWithWorkspace } from "./helpers.ts";

const { app, db } = setupApp();
afterAll(() => db.$pool.end());
const today = localDateOf(new Date(), "Asia/Manila");
const addDays = (d: string, n: number) => {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
type Task = { id: string; title: string; status: string; dueDate: string | null; repeatText: string | null };

describe("tasks", () => {
  it("sorts tasks into Today, Upcoming, Inbox and Completed", async () => {
    const u = await signUpWithWorkspace(app, "tsk-views@example.com");
    const base = `/api/w/${u.personalId}/tasks`;
    const list = (await (
      await req(app, "POST", `/api/w/${u.personalId}/task-lists`, u.headers, { name: "Work" })
    ).json()) as { id: string };
    await req(app, "POST", base, u.headers, { title: "Overdue", dueDate: addDays(today, -2) });
    await req(app, "POST", base, u.headers, { title: "Due today", dueDate: today, listId: list.id });
    await req(app, "POST", base, u.headers, { title: "Next week", dueDate: addDays(today, 7) });
    await req(app, "POST", base, u.headers, { title: "Someday" });
    const get = async (q: string) =>
      ((await (await req(app, "GET", `${base}?${q}`, u.headers)).json()) as Task[]).map((t) => t.title);
    expect(await get("view=today")).toEqual(["Overdue", "Due today"]);
    expect(await get("view=upcoming")).toEqual(["Next week"]);
    expect(await get("view=inbox")).toEqual(["Overdue", "Next week", "Someday"]);
    expect(await get(`list=${list.id}`)).toEqual(["Due today"]);
    expect(await get("q=week")).toEqual(["Next week"]);
    const lists = (await (await req(app, "GET", `/api/w/${u.personalId}/task-lists`, u.headers)).json()) as {
      lists: { open: number }[];
      inboxOpen: number;
    };
    expect(lists.lists[0]!.open).toBe(1);
    expect(lists.inboxOpen).toBe(3);
  });

  it("completing earns XP; a repeating task makes the next one; undo reverses both", async () => {
    const u = await signUpWithWorkspace(app, "tsk-repeat@example.com");
    const base = `/api/w/${u.personalId}/tasks`;
    const t = (await (
      await req(app, "POST", base, u.headers, { title: "Water plants", dueDate: today, recurrence: "FREQ=WEEKLY" })
    ).json()) as Task;
    expect(t.repeatText).toBe("Weekly");
    const done = (await (await req(app, "PATCH", `${base}/${t.id}`, u.headers, { status: "done" })).json()) as {
      xp: number;
      next: Task;
      progress: { totalXp: number };
    };
    expect(done.xp).toBe(10);
    expect(done.next).toMatchObject({ title: "Water plants", dueDate: addDays(today, 7), status: "todo" });
    // Completing again is a no-op for XP.
    const undo = (await (await req(app, "PATCH", `${base}/${t.id}`, u.headers, { status: "todo" })).json()) as {
      xp: number;
    };
    expect(undo.xp).toBe(-10);
    const [gone] = await db.select().from(schema.tasks).where(eq(schema.tasks.id, done.next.id));
    expect(gone).toBeUndefined();
  });

  it("rejects bad repeats, foreign lists and non-member assignees", async () => {
    const a = await signUpWithWorkspace(app, "tsk-refs-a@example.com");
    const b = await signUpWithWorkspace(app, "tsk-refs-b@example.com");
    const bList = (await (
      await req(app, "POST", `/api/w/${b.personalId}/task-lists`, b.headers, { name: "B's" })
    ).json()) as { id: string };
    const base = `/api/w/${a.personalId}/tasks`;
    expect((await req(app, "POST", base, a.headers, { title: "x", recurrence: "FREQ=NOPE" })).status).toBe(400);
    expect((await req(app, "POST", base, a.headers, { title: "x", listId: bList.id })).status).toBe(400);
    expect((await req(app, "POST", base, a.headers, { title: "x", assigneeId: b.userId })).status).toBe(400);
    expect((await req(app, "POST", base, a.headers, { title: "x", assigneeId: a.userId })).status).toBe(201);
  });

  it("keeps tasks inside their workspace", async () => {
    const a = await signUpWithWorkspace(app, "tsk-iso-a@example.com");
    const b = await signUpWithWorkspace(app, "tsk-iso-b@example.com");
    const t = (await (
      await req(app, "POST", `/api/w/${a.personalId}/tasks`, a.headers, { title: "Private" })
    ).json()) as Task;
    expect((await req(app, "GET", `/api/w/${a.personalId}/tasks`, b.headers)).status).toBe(404);
    expect(
      (await req(app, "PATCH", `/api/w/${b.personalId}/tasks/${t.id}`, b.headers, { status: "done" })).status,
    ).toBe(404);
    expect((await req(app, "DELETE", `/api/w/${b.personalId}/tasks/${t.id}`, b.headers)).status).toBe(404);
  });

  it("works in a shared workspace: members write, viewers only read", async () => {
    const owner = await signUpWithWorkspace(app, "tsk-sh-owner@example.com");
    const viewer = await signUpWithWorkspace(app, "tsk-sh-viewer@example.com");
    const org = (await (
      await req(app, "POST", "/api/auth/organization/create", owner.headers, { name: "Home", slug: "home-tsk" })
    ).json()) as {
      id: string;
    };
    await db
      .insert(schema.member)
      .values({ organizationId: org.id, userId: viewer.userId, role: "viewer", createdAt: new Date() });
    const base = `/api/w/${org.id}/tasks`;
    expect(
      (await req(app, "POST", base, owner.headers, { title: "Groceries", assigneeId: viewer.userId })).status,
    ).toBe(201);
    expect((await req(app, "GET", base, viewer.headers)).status).toBe(200);
    expect((await req(app, "POST", base, viewer.headers, { title: "Nope" })).status).toBe(403);
    const members = (await (await req(app, "GET", `/api/w/${org.id}/members`, owner.headers)).json()) as {
      id: string;
    }[];
    expect(members.map((m) => m.id).sort()).toEqual([owner.userId, viewer.userId].sort());

    // A member can't reopen someone else's finished task (and take their XP); an admin/owner can.
    const member = await signUpWithWorkspace(app, "tsk-sh-member@example.com");
    await db
      .insert(schema.member)
      .values({ organizationId: org.id, userId: member.userId, role: "member", createdAt: new Date() });
    const t = (await (await req(app, "POST", base, member.headers, { title: "Dishes" })).json()) as { id: string };
    await req(app, "PATCH", `${base}/${t.id}`, member.headers, { status: "done" });
    const t2 = (await (await req(app, "POST", base, owner.headers, { title: "Laundry" })).json()) as { id: string };
    await req(app, "PATCH", `${base}/${t2.id}`, owner.headers, { status: "done" });
    expect((await req(app, "PATCH", `${base}/${t2.id}`, member.headers, { status: "todo" })).status).toBe(403);
    expect((await req(app, "DELETE", `${base}/${t2.id}`, member.headers)).status).toBe(403);
    expect((await req(app, "PATCH", `${base}/${t.id}`, owner.headers, { status: "todo" })).status).toBe(200);
  });
});
