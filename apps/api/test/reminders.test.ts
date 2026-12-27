import { and, eq, schema } from "@gawi/db";
import { afterAll, describe, expect, it } from "vitest";
import { outbox } from "../src/lib/mailer.ts";
import { desktopCheck, desktopUpcoming } from "../src/modules/reminders/desktop.ts";
import type { Payload, PushResult, PushTarget } from "../src/modules/reminders/push.ts";
import { clip, DIGEST_LINE_CAP, runDigest, runDue } from "../src/modules/reminders/run.ts";
import { decide, deliverAt, inQuiet, localToInstant } from "../src/modules/reminders/schedule.ts";
import { req, setupApp, signUpWithWorkspace } from "./helpers.ts";

const { app, db } = setupApp();
afterAll(() => db.$pool.end());
const uniq = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const json = async <T>(r: Promise<Response> | Response) => (await (await r).json()) as T;
const TZ = "Asia/Manila";
const at = (day: string, time: string) => localToInstant(day, time, TZ);
const quiet = { quietEnabled: true, quietFrom: "22:00", quietTo: "07:00" };

/** Records what would have been pushed; answers with `result`. */
function fakeSender(result: PushResult = "ok") {
  const calls: { endpoint: string; payload: Payload }[] = [];
  const send = async (sub: PushTarget, payload: Payload) => {
    calls.push({ endpoint: sub.endpoint, payload });
    return result;
  };
  return { calls, send };
}

async function userWithBrowser() {
  const u = await signUpWithWorkspace(app, `rm-${uniq()}@example.com`);
  const endpoint = `https://fcm.googleapis.com/fcm/send/${uniq()}`;
  const r = await req(app, "POST", "/api/notifications/push/subscribe", u.headers, {
    endpoint,
    keys: { p256dh: "fake-p256dh-for-tests", auth: "fake-auth-for-tests" },
    label: "Chrome on macOS",
  });
  expect(r.status).toBe(201);
  // These tests run the clock in 2099; keep the sign-in live then, or delivery (rightly) skips it.
  await db
    .update(schema.session)
    .set({ expiresAt: new Date("2100-01-01") })
    .where(eq(schema.session.userId, u.userId));
  return { ...u, w: `/api/w/${u.personalId}`, endpoint };
}

const notes = (userId: string) => db.select().from(schema.notifications).where(eq(schema.notifications.userId, userId));

describe("reminder timing", () => {
  it("resolves local times, quiet hours that cross midnight, and lateness", () => {
    expect(at("2099-03-10", "15:00").toISOString()).toBe("2099-03-10T07:00:00.000Z");
    expect(inQuiet("23:30", "22:00", "07:00")).toBe(true);
    expect(inQuiet("06:59", "22:00", "07:00")).toBe(true);
    expect(inQuiet("07:00", "22:00", "07:00")).toBe(false);
    expect(inQuiet("13:00", "12:00", "14:00")).toBe(true);
    // Evening part waits until tomorrow morning; early-morning part waits until this morning.
    expect(deliverAt(at("2099-03-10", "23:30"), TZ, quiet).toISOString()).toBe(at("2099-03-11", "07:00").toISOString());
    expect(deliverAt(at("2099-03-11", "05:00"), TZ, quiet).toISOString()).toBe(at("2099-03-11", "07:00").toISOString());
    expect(deliverAt(at("2099-03-11", "05:00"), TZ, { ...quiet, quietEnabled: false }).toISOString()).toBe(
      at("2099-03-11", "05:00").toISOString(),
    );
    const due = at("2099-03-10", "15:00");
    const plus = (m: number) => new Date(due.getTime() + m * 60_000);
    expect(decide(plus(-1), due)).toBe("wait");
    expect(decide(plus(5), due)).toBe("push");
    expect(decide(plus(60), due)).toBe("inbox");
    expect(decide(plus(13 * 60), due)).toBe("skip");
  });
});

describe("reminders", () => {
  it("pushes a task reminder once, on time, and keeps late ones in the bell only", async () => {
    const u = await userWithBrowser();
    const task = await json<{ id: string }>(
      req(app, "POST", `${u.w}/tasks`, u.headers, { title: "Pay rent", dueDate: "2099-03-10", dueTime: "15:00" }),
    );
    const r = await req(app, "POST", `${u.w}/reminders`, u.headers, {
      kind: "task",
      targetId: task.id,
      offsetMinutes: 30,
    });
    expect(r.status).toBe(201);
    // Same reminder twice is one reminder.
    await req(app, "POST", `${u.w}/reminders`, u.headers, { kind: "task", targetId: task.id, offsetMinutes: 30 });
    const list = await json<unknown[]>(req(app, "GET", `${u.w}/reminders?kind=task&targetId=${task.id}`, u.headers));
    expect(list).toHaveLength(1);

    const fake = fakeSender();
    await runDue(db, at("2099-03-10", "14:20"), fake.send);
    expect(await notes(u.userId)).toHaveLength(0);

    await runDue(db, at("2099-03-10", "14:31"), fake.send);
    const mine = fake.calls.filter((c) => c.endpoint === u.endpoint);
    expect(mine).toHaveLength(1);
    expect(mine[0]!.payload).toMatchObject({
      title: "Pay rent",
      body: "Due in 30 minutes",
      url: `/tasks?task=${task.id}`,
    });
    await runDue(db, at("2099-03-10", "14:33"), fake.send);
    expect(fake.calls.filter((c) => c.endpoint === u.endpoint)).toHaveLength(1);
    const [n] = await notes(u.userId);
    expect(n!.pushedAt).not.toBeNull();

    // Missed by an hour (server was down): recorded, not pushed.
    const late = await json<{ id: string }>(
      req(app, "POST", `${u.w}/tasks`, u.headers, { title: "Water plants", dueDate: "2099-03-10", dueTime: "13:00" }),
    );
    await req(app, "POST", `${u.w}/reminders`, u.headers, { kind: "task", targetId: late.id, offsetMinutes: 0 });
    await runDue(db, at("2099-03-10", "14:05"), fake.send);
    const lateRow = (await notes(u.userId)).find((x) => x.title === "Water plants");
    expect(lateRow?.pushedAt).toBeNull();
    expect(fake.calls.filter((c) => c.endpoint === u.endpoint)).toHaveLength(1);

    // The bell lists both, newest first; marking read clears the count.
    const bell = await json<{ items: { title: string }[]; unread: number }>(
      req(app, "GET", "/api/notifications", u.headers),
    );
    expect(bell.unread).toBe(2);
    expect(bell.items.map((i) => i.title)).toEqual(["Pay rent", "Water plants"]);
    await req(app, "POST", "/api/notifications/read", u.headers, {});
    expect((await json<{ unread: number }>(req(app, "GET", "/api/notifications", u.headers))).unread).toBe(0);
  });

  it("holds reminders through quiet hours, skips done tasks and switched-off types", async () => {
    const u = await userWithBrowser();
    const night = await json<{ id: string }>(
      req(app, "POST", `${u.w}/tasks`, u.headers, { title: "Night task", dueDate: "2099-04-10", dueTime: "23:30" }),
    );
    await req(app, "POST", `${u.w}/reminders`, u.headers, { kind: "task", targetId: night.id, offsetMinutes: 0 });
    const done = await json<{ id: string }>(
      req(app, "POST", `${u.w}/tasks`, u.headers, { title: "Finished", dueDate: "2099-04-11", dueTime: "08:00" }),
    );
    await req(app, "POST", `${u.w}/reminders`, u.headers, { kind: "task", targetId: done.id, offsetMinutes: 0 });
    await req(app, "PATCH", `${u.w}/tasks/${done.id}`, u.headers, { status: "done" });

    const fake = fakeSender();
    // In the bell at its time, but no buzz until quiet hours end.
    await runDue(db, at("2099-04-10", "23:31"), fake.send);
    const [held] = await notes(u.userId);
    expect(held).toMatchObject({ title: "Night task", pushedAt: null });
    await runDue(db, at("2099-04-11", "03:00"), fake.send);
    expect(fake.calls.filter((c) => c.endpoint === u.endpoint)).toHaveLength(0);
    await runDue(db, at("2099-04-11", "07:01"), fake.send);
    await runDue(db, at("2099-04-11", "07:03"), fake.send);
    expect(fake.calls.filter((c) => c.endpoint === u.endpoint).map((c) => c.payload.title)).toEqual(["Night task"]);
    await runDue(db, at("2099-04-11", "08:01"), fake.send);
    expect((await notes(u.userId)).map((n) => n.title)).toEqual(["Night task"]);

    // Reminders switched off: nothing recorded.
    const off = await json<{ id: string }>(
      req(app, "POST", `${u.w}/tasks`, u.headers, { title: "Muted", dueDate: "2099-04-12", dueTime: "10:00" }),
    );
    await req(app, "POST", `${u.w}/reminders`, u.headers, { kind: "task", targetId: off.id, offsetMinutes: 0 });
    const s = await req(app, "PUT", "/api/notifications/settings", u.headers, {
      reminders: false,
      bills: true,
      quietEnabled: true,
      quietFrom: "22:00",
      quietTo: "07:00",
    });
    expect(s.status).toBe(200);
    await runDue(db, at("2099-04-12", "10:01"), fake.send);
    expect((await notes(u.userId)).map((n) => n.title)).not.toContain("Muted");
  });

  it("still pushes after the longest quiet hours", async () => {
    const u = await userWithBrowser();
    await req(app, "PUT", "/api/notifications/settings", u.headers, {
      reminders: true,
      bills: true,
      quietEnabled: true,
      quietFrom: "20:00",
      quietTo: "09:00",
    });
    const t = await json<{ id: string }>(
      req(app, "POST", `${u.w}/tasks`, u.headers, { title: "Evening", dueDate: "2099-09-01", dueTime: "20:00" }),
    );
    await req(app, "POST", `${u.w}/reminders`, u.headers, { kind: "task", targetId: t.id, offsetMinutes: 0 });
    const fake = fakeSender();
    await runDue(db, at("2099-09-01", "20:01"), fake.send);
    await runDue(db, at("2099-09-02", "09:01"), fake.send);
    expect(fake.calls.filter((c) => c.endpoint === u.endpoint).map((c) => c.payload.title)).toEqual(["Evening"]);
  });

  it("reminds about trackers unless already done, and bills 3 days ahead", async () => {
    const u = await userWithBrowser();
    const water = await json<{ id: string }>(
      req(app, "POST", `${u.w}/trackers`, u.headers, {
        name: "Water",
        type: "number",
        unit: "ml",
        aggregation: "sum",
        goalValue: 2000,
      }),
    );
    const r = await req(app, "POST", `${u.w}/reminders`, u.headers, {
      kind: "tracker",
      targetId: water.id,
      time: "15:00",
    });
    expect(r.status).toBe(201);
    await db.insert(schema.trackerEntries).values({
      workspaceId: u.personalId,
      createdBy: u.userId,
      trackerId: water.id,
      value: 2500,
      occurredAt: at("2099-05-01", "09:00"),
      localDate: "2099-05-01",
    });
    const fake = fakeSender();
    await runDue(db, at("2099-05-01", "15:01"), fake.send); // goal met → quiet
    await runDue(db, at("2099-05-02", "15:01"), fake.send); // nothing logged → reminded
    const mine = fake.calls.filter((c) => c.endpoint === u.endpoint);
    expect(mine.map((c) => c.payload)).toEqual([
      expect.objectContaining({ title: "Water", url: `/trackers/${water.id}` }),
    ]);

    await req(app, "POST", `${u.w}/money/bills`, u.headers, {
      name: "Internet",
      amount: 169900,
      recurrence: "FREQ=MONTHLY",
      nextDue: "2099-05-13",
    });
    await runDue(db, at("2099-05-10", "09:02"), fake.send);
    const bill = fake.calls.filter((c) => c.endpoint === u.endpoint && c.payload.title === "Internet");
    expect(bill).toHaveLength(1);
    expect(bill[0]!.payload.body).toMatch(/due in 3 days/);
  });

  it("drops browsers the push service says are gone, and refuses unsafe endpoints", async () => {
    const u = await userWithBrowser();
    const t = await json<{ id: string }>(
      req(app, "POST", `${u.w}/tasks`, u.headers, { title: "Gone", dueDate: "2099-06-01", dueTime: "12:00" }),
    );
    await req(app, "POST", `${u.w}/reminders`, u.headers, { kind: "task", targetId: t.id, offsetMinutes: 0 });
    await runDue(db, at("2099-06-01", "12:01"), fakeSender("gone").send);
    const subs = await db.select().from(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.userId, u.userId));
    expect(subs).toHaveLength(0);

    for (const endpoint of [
      "http://fcm.googleapis.com/fcm/send/x",
      "https://169.254.169.254/latest",
      "https://fcm.googleapis.com.evil.example/x",
      "https://fcm.googleapis.com:8443/x",
      "https://localhost/x",
    ]) {
      const r = await req(app, "POST", "/api/notifications/push/subscribe", u.headers, {
        endpoint,
        keys: { p256dh: "abc", auth: "def" },
      });
      expect(r.status, endpoint).toBe(400);
    }
  });

  it("keeps reminders private and tidy", async () => {
    const a = await userWithBrowser();
    const b = await userWithBrowser();
    const t = await json<{ id: string }>(
      req(app, "POST", `${a.w}/tasks`, a.headers, { title: "Mine", dueDate: "2099-07-01" }),
    );
    // Someone else can't remind themselves about a task in a workspace they're not in.
    expect(
      (await req(app, "POST", `${a.w}/reminders`, b.headers, { kind: "task", targetId: t.id, offsetMinutes: 0 }))
        .status,
    ).toBe(404);
    expect(
      (await req(app, "POST", `${b.w}/reminders`, b.headers, { kind: "task", targetId: t.id, offsetMinutes: 0 }))
        .status,
    ).toBe(404);
    const rem = await json<{ id: string }>(
      req(app, "POST", `${a.w}/reminders`, a.headers, { kind: "task", targetId: t.id, offsetMinutes: 60 }),
    );
    expect((await req(app, "DELETE", `${b.w}/reminders/${rem.id}`, b.headers)).status).toBe(404);
    // Deleting the task takes its reminders.
    await req(app, "DELETE", `${a.w}/tasks/${t.id}`, a.headers);
    const left = await db
      .select()
      .from(schema.reminders)
      .where(and(eq(schema.reminders.targetId, t.id)));
    expect(left).toHaveLength(0);

    // A test send goes in the bell even without push configured, and can't be spammed.
    const test = await json<{ pushed: boolean; browsers: number }>(
      req(app, "POST", "/api/notifications/push/test", a.headers),
    );
    expect(test).toEqual({ pushed: false, browsers: 1 });
    expect((await req(app, "POST", "/api/notifications/push/test", a.headers)).status).toBe(429);
    const push = await json<{ publicKey: string | null; browsers: { label: string }[] }>(
      req(app, "GET", "/api/notifications/push", a.headers),
    );
    expect(push.browsers.map((x) => x.label)).toEqual(["Chrome on macOS"]);

    // Quiet hours need two different times.
    const bad = await req(app, "PUT", "/api/notifications/settings", a.headers, {
      reminders: true,
      bills: true,
      quietEnabled: true,
      quietFrom: "22:00",
      quietTo: "22:00",
    });
    expect(bad.status).toBe(400);
  });

  it("repeating tasks move their reminders along, and back on undo", async () => {
    const u = await userWithBrowser();
    let id = (
      await json<{ id: string }>(
        req(app, "POST", `${u.w}/tasks`, u.headers, {
          title: "Daily",
          dueDate: "2099-08-01",
          recurrence: "FREQ=DAILY",
        }),
      )
    ).id;
    await req(app, "POST", `${u.w}/reminders`, u.headers, { kind: "task", targetId: id, offsetMinutes: 1440 });
    const first = id;
    for (let i = 0; i < 3; i++) {
      const done = await json<{ next: { id: string } | null }>(
        req(app, "PATCH", `${u.w}/tasks/${id}`, u.headers, { status: "done" }),
      );
      id = done.next!.id;
    }
    const mine = await db.select().from(schema.reminders).where(eq(schema.reminders.createdBy, u.userId));
    expect(mine.map((r) => [r.targetId, r.offsetMinutes])).toEqual([[id, 1440]]);
    expect(id).not.toBe(first);
    // Undo the last completion: the reminder goes back to the task that's open again.
    const prev = (
      await db.select({ id: schema.tasks.id }).from(schema.tasks).where(eq(schema.tasks.spawnedTaskId, id))
    )[0]!.id;
    await req(app, "PATCH", `${u.w}/tasks/${prev}`, u.headers, { status: "todo" });
    const back = await db.select().from(schema.reminders).where(eq(schema.reminders.createdBy, u.userId));
    expect(back.map((r) => r.targetId)).toEqual([prev]);
  });

  it("stops at sign-out, for banned people, and for workspaces left", async () => {
    const u = await userWithBrowser();
    const t = await json<{ id: string }>(
      req(app, "POST", `${u.w}/tasks`, u.headers, { title: "Private", dueDate: "2099-10-01", dueTime: "12:00" }),
    );
    await req(app, "POST", `${u.w}/reminders`, u.headers, { kind: "task", targetId: t.id, offsetMinutes: 0 });

    // Banned: nothing recorded, nothing pushed.
    await db.update(schema.user).set({ banned: true }).where(eq(schema.user.id, u.userId));
    const fake = fakeSender();
    await runDue(db, at("2099-10-01", "12:01"), fake.send);
    expect(await notes(u.userId)).toHaveLength(0);
    await db.update(schema.user).set({ banned: false }).where(eq(schema.user.id, u.userId));

    // Something from a workspace they're not (or no longer) in doesn't show in the bell.
    const other = await signUpWithWorkspace(app, `rm-other-${uniq()}@example.com`);
    await db.insert(schema.notifications).values({
      userId: u.userId,
      workspaceId: other.personalId,
      kind: "reminder",
      title: "Not yours anymore",
      occurrenceKey: `left:${uniq()}`,
      fireAt: new Date(),
    });
    const bell = await json<{ items: { title: string }[]; unread: number }>(
      req(app, "GET", "/api/notifications", u.headers),
    );
    expect(bell.items.map((i) => i.title)).not.toContain("Not yours anymore");
    expect(bell.unread).toBe(0);

    // Signing out removes this browser's subscription; the reminder stays in the bell only.
    expect((await req(app, "POST", "/api/auth/sign-out", u.headers, {})).status).toBe(200);
    const subs = await db.select().from(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.userId, u.userId));
    expect(subs).toHaveLength(0);
    await runDue(db, at("2099-10-01", "12:02"), fake.send);
    expect(fake.calls.filter((c) => c.endpoint === u.endpoint)).toHaveLength(0);
    expect((await notes(u.userId)).map((n) => n.title)).toContain("Private");
  });

  it("repeating tasks carry their reminders to the next one", async () => {
    const u = await userWithBrowser();
    const t = await json<{ id: string }>(
      req(app, "POST", `${u.w}/tasks`, u.headers, {
        title: "Weekly",
        dueDate: "2099-08-01",
        recurrence: "FREQ=WEEKLY",
      }),
    );
    await req(app, "POST", `${u.w}/reminders`, u.headers, { kind: "task", targetId: t.id, offsetMinutes: 1440 });
    const done = await json<{ next: { id: string } | null }>(
      req(app, "PATCH", `${u.w}/tasks/${t.id}`, u.headers, { status: "done" }),
    );
    expect(done.next).not.toBeNull();
    const carried = await json<{ offsetMinutes: number }[]>(
      req(app, "GET", `${u.w}/reminders?kind=task&targetId=${done.next!.id}`, u.headers),
    );
    expect(carried.map((r) => r.offsetMinutes)).toEqual([1440]);
  });
});

describe("the Mac app's reminders", () => {
  it("lists the next day's reminders at their real time and re-checks each just before it shows", async () => {
    const u = await signUpWithWorkspace(app, `dk-${uniq()}@example.com`);
    const other = await signUpWithWorkspace(app, `dk-${uniq()}@example.com`);
    await db.update(schema.user).set({ timezone: TZ }).where(eq(schema.user.id, u.userId));
    const w = `/api/w/${u.personalId}`;
    const task = async (title: string, dueTime: string, offsetMinutes: number) => {
      const t = await json<{ id: string }>(
        req(app, "POST", `${w}/tasks`, u.headers, { title, dueDate: "2099-06-10", dueTime }),
      );
      expect(
        (await req(app, "POST", `${w}/reminders`, u.headers, { kind: "task", targetId: t.id, offsetMinutes })).status,
      ).toBe(201);
      return t.id;
    };
    const rent = await task("Pay rent", "15:00", 30);
    await task("Late night", "23:30", 0);
    const water = await json<{ id: string }>(
      req(app, "POST", `${w}/trackers`, u.headers, {
        name: "Water",
        type: "number",
        unit: "ml",
        aggregation: "sum",
        goalValue: 2000,
      }),
    );
    await req(app, "POST", `${w}/reminders`, u.headers, { kind: "tracker", targetId: water.id, time: "15:00" });

    // 9:00 AM: the day ahead, soonest first. 23:30 falls in quiet hours, so it shows at 7:00 the next morning.
    const ahead = await desktopUpcoming(db, u.userId, at("2099-06-10", "09:00"));
    expect(ahead.map((i) => i.title)).toEqual(["Pay rent", "Water", "Late night"]);
    expect(ahead.map((i) => i.at.toISOString())).toEqual(
      [at("2099-06-10", "14:30"), at("2099-06-10", "15:00"), at("2099-06-11", "07:00")].map((d) => d.toISOString()),
    );
    expect(ahead[0]).toMatchObject({ body: "Due in 30 minutes", url: `/tasks?task=${rent}` });
    expect(await desktopUpcoming(db, other.userId, at("2099-06-10", "09:00"))).toEqual([]);

    // Reminders switched off in Settings: nothing to show.
    const settings = await json<Record<string, unknown>>(req(app, "GET", "/api/notifications/settings", u.headers));
    await req(app, "PUT", "/api/notifications/settings", u.headers, { ...settings, reminders: false });
    expect(await desktopUpcoming(db, u.userId, at("2099-06-10", "09:00"))).toEqual([]);
    await req(app, "PUT", "/api/notifications/settings", u.headers, settings);

    // The last-moment check: still wanted, then not once the task is done or the water is logged.
    const rentKey = ahead[0]!.key;
    const waterKey = ahead[1]!.key;
    expect(await desktopCheck(db, u.userId, rentKey, at("2099-06-10", "14:30"))).toEqual({
      wanted: true,
      item: { title: "Pay rent", body: "Due in 30 minutes", url: `/tasks?task=${rent}` },
    });
    await req(app, "PATCH", `${w}/tasks/${rent}`, u.headers, { status: "done" });
    expect((await desktopCheck(db, u.userId, rentKey, at("2099-06-10", "14:31"))).wanted).toBe(false);
    expect((await desktopCheck(db, u.userId, waterKey, at("2099-06-10", "15:00"))).wanted).toBe(true);
    await db.insert(schema.trackerEntries).values({
      workspaceId: u.personalId,
      createdBy: u.userId,
      trackerId: water.id,
      value: 2500,
      occurredAt: at("2099-06-10", "12:00"),
      localDate: "2099-06-10",
    });
    expect((await desktopCheck(db, u.userId, waterKey, at("2099-06-10", "15:01"))).wanted).toBe(false);
    // Unknown, or someone else's: never.
    expect((await desktopCheck(db, other.userId, waterKey, at("2099-06-10", "15:00"))).wanted).toBe(false);
    expect((await desktopCheck(db, u.userId, "task:nope", at("2099-06-10", "15:00"))).wanted).toBe(false);

    // Already read in the bell (say, on the phone): dropped from the list and from the check.
    const callId = await task("Call bank", "16:00", 0);
    await runDue(db, at("2099-06-10", "16:01"), null);
    await req(app, "POST", "/api/notifications/read", u.headers, {});
    const later = await desktopUpcoming(db, u.userId, at("2099-06-10", "16:05"));
    expect(later.map((i) => i.title)).not.toContain("Call bank");
    expect(
      (await desktopCheck(db, u.userId, `task:${callId}:2099-06-10T16:00`, at("2099-06-10", "16:05"))).wanted,
    ).toBe(false);
    // More than two hours late (a Mac asleep all afternoon): today's water is left to the bell; tomorrow's is next.
    const evening = await desktopUpcoming(db, u.userId, at("2099-06-10", "18:00"));
    expect(evening.map((i) => [i.title, i.at.toISOString()])).toEqual([
      ["Late night", at("2099-06-11", "07:00").toISOString()],
      ["Water", at("2099-06-11", "15:00").toISOString()],
    ]);

    // A test from Settings is listed straight away, quiet hours or not, until it's read.
    await db.insert(schema.notifications).values({
      userId: u.userId,
      kind: "test",
      title: "Gawi",
      occurrenceKey: "test:dk",
      fireAt: new Date(),
    });
    expect((await desktopUpcoming(db, u.userId)).map((i) => i.key)).toContain("test:dk");
    expect((await desktopCheck(db, u.userId, "test:dk")).wanted).toBe(true);

    // Signed in only, and the check needs a key.
    expect((await req(app, "GET", "/api/notifications/desktop", {})).status).toBe(401);
    expect((await req(app, "GET", "/api/notifications/desktop", u.headers)).status).toBe(200);
    expect((await req(app, "GET", "/api/notifications/desktop/check", u.headers)).status).toBe(400);
    expect((await req(app, "GET", "/api/notifications/desktop/check?key=test%3Adk", u.headers)).status).toBe(200);
  });
});

describe("calendar events and the morning email", () => {
  it("pushes timed events 30 minutes ahead and all-day ones at 9:00, to every member, once", async () => {
    const u = await userWithBrowser();
    const fake = fakeSender();
    const ev = (body: Record<string, unknown>) => req(app, "POST", `${u.w}/calendar/events`, u.headers, body);
    expect(
      (
        await ev({
          title: "Dentist",
          startDate: "2099-11-03",
          allDay: false,
          startTime: "15:00",
          endTime: "16:00",
          location: "Makati Med",
        })
      ).status,
    ).toBe(201);
    expect((await ev({ title: "Lola's birthday", startDate: "2099-11-03" })).status).toBe(201);
    await runDue(db, at("2099-11-03", "09:02"), fake.send);
    expect(fake.calls.filter((c) => c.endpoint === u.endpoint).map((c) => c.payload.title)).toEqual([
      "Lola's birthday",
    ]);
    await runDue(db, at("2099-11-03", "14:20"), fake.send);
    expect(fake.calls.filter((c) => c.endpoint === u.endpoint)).toHaveLength(1);
    await runDue(db, at("2099-11-03", "14:31"), fake.send);
    await runDue(db, at("2099-11-03", "14:33"), fake.send);
    const dentist = fake.calls.filter((c) => c.endpoint === u.endpoint && c.payload.title === "Dentist");
    expect(dentist).toHaveLength(1);
    expect(dentist[0]!.payload.body).toBe("Starts at 3:00 PM · Makati Med");
    expect(dentist[0]!.payload.url).toBe("/calendar?view=agenda&date=2099-11-03");

    // Switched off: still nothing pushed for the next one.
    const s = await json<Record<string, unknown>>(req(app, "GET", "/api/notifications/settings", u.headers));
    expect(s.events).toBe(true);
    await req(app, "PUT", "/api/notifications/settings", u.headers, { ...s, events: false });
    await ev({ title: "Team lunch", startDate: "2099-11-04", allDay: false, startTime: "12:00", endTime: "13:00" });
    await runDue(db, at("2099-11-04", "11:31"), fake.send);
    expect(fake.calls.some((c) => c.payload.title === "Team lunch")).toBe(false);
  });

  it("emails confirmed people one morning summary on days with events or bills, and none otherwise", async () => {
    const u = await userWithBrowser();
    const email = `dg-${uniq()}@example.com`;
    await db.update(schema.user).set({ email, emailVerified: true }).where(eq(schema.user.id, u.userId));
    await req(app, "POST", `${u.w}/calendar/events`, u.headers, {
      title: "Standup",
      startDate: "2099-11-15",
      allDay: false,
      startTime: "09:30",
      endTime: "09:45",
    });
    await req(app, "POST", `${u.w}/calendar/events`, u.headers, {
      title: "Weekly review",
      startDate: "2099-11-08",
      recurrence: "FREQ=WEEKLY",
    });
    await req(app, "POST", `${u.w}/money/bills`, u.headers, {
      name: "Internet",
      amount: 169900,
      recurrence: "FREQ=MONTHLY",
      nextDue: "2099-11-15",
    });
    const mine = () => outbox.filter((m) => m.to === email && m.kind === "daily-digest");

    await runDigest(db, at("2099-11-15", "06:40")); // before 7:00
    expect(mine()).toHaveLength(0);
    await runDigest(db, at("2099-11-15", "07:05"));
    await runDigest(db, at("2099-11-15", "07:20")); // same morning: still one
    expect(mine()).toHaveLength(1);
    const m = mine()[0]!;
    expect(m.subject).toBe("Today on Gawi: 3 on your day");
    for (const t of ["sunday, november 15", "weekly review", "9:30 am", "standup", "internet", "₱1,699.00"])
      expect(m.text.toLowerCase()).toContain(t);
    expect(m.text.indexOf("Weekly review")).toBeLessThan(m.text.indexOf("Standup")); // all-day first

    // A day with nothing on sends nothing; turning it off stops it.
    await runDigest(db, at("2099-11-16", "07:05"));
    expect(mine()).toHaveLength(1);
    const s = await json<Record<string, unknown>>(req(app, "GET", "/api/notifications/settings", u.headers));
    await req(app, "PUT", "/api/notifications/settings", u.headers, { ...s, emailDigest: false });
    await runDigest(db, at("2099-11-22", "07:05")); // the weekly review repeats, but the email is off
    expect(mine()).toHaveLength(1);
  });
});

describe("morning email safety", () => {
  it("breaks links in titles and caps long days", async () => {
    const z = "\u200b";
    expect(clip("Pay at https://evil.example/login")).toBe(`Pay at https:${z}//evil.${z}example/login`);
    expect(clip("mail admin@bank.ph now")).toBe(`mail admin@${z}bank.${z}ph now`);
    expect(clip("Dinner at 7.30")).toBe(`Dinner at 7.${z}30`);
    expect(clip("x".repeat(120))).toHaveLength(80);
    expect(clip("see bit.ly/x and evil.c_m and ex\u3002com")).toBe(
      `see bit.${z}ly/x and evil.${z}c_m and ex\u3002${z}com`,
    );
    expect(clip("Ends here. Then more")).toBe("Ends here. Then more");

    const u = await userWithBrowser();
    const email = `dgcap-${uniq()}@example.com`;
    await db.update(schema.user).set({ email, emailVerified: true }).where(eq(schema.user.id, u.userId));
    for (let i = 0; i < DIGEST_LINE_CAP + 5; i++)
      await req(app, "POST", `${u.w}/calendar/events`, u.headers, { title: `Event ${i}`, startDate: "2099-12-07" });
    await runDigest(db, at("2099-12-07", "07:05"));
    const m = outbox.find((x) => x.to === email && x.kind === "daily-digest")!;
    expect(m.text).toContain("and 6 more in Gawi");
    expect(m.text).not.toContain("Event 1, ");
  });
});
