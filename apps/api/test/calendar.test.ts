import { schema } from "@gawi/db";
import { afterAll, describe, expect, it } from "vitest";
import { nextOccurrence, occurrencesBetween } from "../src/lib/recurrence.ts";
import { req, setupApp, signUpWithWorkspace } from "./helpers.ts";

const { app, db } = setupApp();
afterAll(() => db.$pool.end());
const uniq = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
const json = async <T>(r: Promise<Response> | Response) => (await (await r).json()) as T;
type Item = {
  key: string;
  kind: string;
  id: string;
  title: string;
  date: string;
  endDate: string | null;
  projected: boolean;
  done: boolean;
  amount: number | null;
  startTime: string | null;
};
type Feed = { items: Item[] };
type Ev = { id: string; skipDates: string[]; endDate: string | null; startTime: string | null; allDay: boolean };

describe("recurrence expansion", () => {
  it("counts the start as the first occurrence and stays inside the range", () => {
    expect(occurrencesBetween("FREQ=WEEKLY;BYDAY=MO", "2027-01-04", "2027-01-01", "2027-01-31")).toEqual([
      "2027-01-04",
      "2027-01-11",
      "2027-01-18",
      "2027-01-25",
    ]);
    expect(occurrencesBetween("FREQ=MONTHLY;BYMONTHDAY=-1", "2027-01-31", "2027-02-01", "2027-03-31")).toEqual([
      "2027-02-28",
      "2027-03-31",
    ]);
    expect(occurrencesBetween("FREQ=SECONDLY", "2027-01-01", "2027-01-01", "2027-01-31")).toEqual([]);
    // Old starts jump ahead instead of walking every day, and keep the same pattern.
    const t0 = performance.now();
    expect(occurrencesBetween("FREQ=DAILY", "1900-01-01", "2199-12-01", "2199-12-03")).toEqual([
      "2199-12-01",
      "2199-12-02",
      "2199-12-03",
    ]);
    // Every other week keeps its phase: the expected dates are counted by hand from the start.
    const biweekly: string[] = [];
    for (let t = Date.parse("1900-01-01"); t <= Date.parse("2026-12-31"); t += 14 * 86_400_000) {
      const d = new Date(t).toISOString().slice(0, 10);
      if (d >= "2026-12-01") biweekly.push(d);
    }
    expect(occurrencesBetween("FREQ=WEEKLY;INTERVAL=2", "1900-01-01", "2026-12-01", "2026-12-31")).toEqual(biweekly);
    expect(occurrencesBetween("FREQ=WEEKLY;INTERVAL=3;BYDAY=MO,FR", "2026-01-05", "2026-03-01", "2026-03-31")).toEqual([
      "2026-03-09",
      "2026-03-13",
      "2026-03-30",
    ]);
    expect(occurrencesBetween("FREQ=MONTHLY", "1900-01-31", "2027-01-01", "2027-03-31")).toEqual([
      "2027-01-31",
      "2027-03-31",
    ]);
    expect(occurrencesBetween("FREQ=YEARLY;INTERVAL=4", "1904-02-29", "2027-01-01", "2028-12-31")).toEqual([
      "2028-02-29",
    ]);
    expect(occurrencesBetween("FREQ=MONTHLY;INTERVAL=3", "2026-01-15", "2027-01-01", "2027-12-31")).toEqual([
      "2027-01-15",
      "2027-04-15",
      "2027-07-15",
      "2027-10-15",
    ]);
    // Rules that can never match (April 31st, Feb 30th via the start's day) return nothing, quickly.
    expect(occurrencesBetween("FREQ=YEARLY;BYMONTH=4", "1900-01-31", "2199-01-01", "2199-03-31")).toEqual([]);
    expect(
      occurrencesBetween("FREQ=MONTHLY;INTERVAL=12;BYMONTHDAY=31", "1900-04-01", "2199-01-01", "2199-03-31"),
    ).toEqual([]);
    expect(nextOccurrence("FREQ=YEARLY;BYMONTH=4", "2026-01-31")).toBeNull();
    // Next occurrence keeps its old behaviour.
    expect(nextOccurrence("FREQ=MONTHLY;BYMONTHDAY=5", "2026-12-05")).toBe("2027-01-05");
    expect(nextOccurrence("FREQ=MONTHLY;BYMONTHDAY=-1", "2027-01-31")).toBe("2027-02-28");
    expect(nextOccurrence("FREQ=WEEKLY;BYDAY=MO,TH", "2026-12-24")).toBe("2026-12-28");
    expect(nextOccurrence("FREQ=YEARLY", "2024-02-29")).toBe("2028-02-29");
    expect(nextOccurrence("FREQ=WEEKLY;INTERVAL=2", "2026-12-25")).toBe("2027-01-08");
    expect(performance.now() - t0).toBeLessThan(500);
    expect(occurrencesBetween("FREQ=DAILY", "2027-02-01", "2027-01-01", "2027-01-31")).toEqual([]);
  });
});

describe("calendar", () => {
  it("tags an event and repeats twice a month on the 15th and the last day", async () => {
    const u = await signUpWithWorkspace(app, `c-tag-${uniq()}`);
    const base = `/api/w/${u.personalId}/calendar`;
    const pay = await json<{ id: string; tag: string; repeatText: string }>(
      req(app, "POST", `${base}/events`, u.headers, {
        title: "Payday",
        startDate: "2027-01-15",
        recurrence: "FREQ=MONTHLY;BYMONTHDAY=15,-1",
        tag: " Salary ",
      }),
    );
    expect(pay).toMatchObject({ tag: "Salary", repeatText: "Twice a month: the 15th and last day" });
    type F = { items: { id: string; date: string; tag: string | null }[] };
    const feed = await json<F>(req(app, "GET", `${base}?from=2027-01-01&to=2027-03-31`, u.headers));
    expect(feed.items.filter((i) => i.id === pay.id).map((i) => i.date)).toEqual([
      "2027-01-15",
      "2027-01-31",
      "2027-02-15",
      "2027-02-28",
      "2027-03-15",
      "2027-03-31",
    ]);
    expect(feed.items.find((i) => i.id === pay.id)?.tag).toBe("Salary");
    // Clearing the tag.
    const cleared = await json<{ tag: string | null }>(
      req(app, "PATCH", `${base}/events/${pay.id}`, u.headers, { tag: "" }),
    );
    expect(cleared.tag).toBeNull();
  });

  it("creates, expands, skips and deletes events", async () => {
    const u = await signUpWithWorkspace(app, `c1-${uniq()}`);
    const base = `/api/w/${u.personalId}/calendar`;
    const one = await req(app, "POST", `${base}/events`, u.headers, {
      title: "Dentist",
      startDate: "2027-01-12",
      allDay: false,
      startTime: "09:30",
      endTime: "10:15",
      location: "Makati",
    });
    expect(one.status).toBe(201);
    const trip = await json<Ev>(
      req(app, "POST", `${base}/events`, u.headers, {
        title: "Baguio trip",
        startDate: "2027-01-30",
        endDate: "2027-02-02",
      }),
    );
    const gym = await json<Ev>(
      req(app, "POST", `${base}/events`, u.headers, {
        title: "Badminton",
        startDate: "2027-01-05",
        allDay: false,
        startTime: "19:00",
        recurrence: "FREQ=WEEKLY;BYDAY=TU",
      }),
    );
    // Bad shapes are refused.
    for (const bad of [
      { title: "x", startDate: "2027-01-01", allDay: false },
      { title: "x", startDate: "2027-01-01", allDay: false, startTime: "10:00", endTime: "09:00" },
      { title: "x", startDate: "2027-01-05", endDate: "2027-01-01" },
      { title: "x", startDate: "2027-01-01", endDate: "2027-03-01" },
      { title: "x", startDate: "2027-01-01", recurrence: "FREQ=SECONDLY" },
    ])
      expect((await req(app, "POST", `${base}/events`, u.headers, bad)).status).toBe(400);

    const jan = await json<Feed>(req(app, "GET", `${base}?from=2027-01-01&to=2027-01-31`, u.headers));
    const titles = jan.items.map((i) => `${i.date} ${i.title}`);
    expect(titles).toContain("2027-01-12 Dentist");
    expect(jan.items.filter((i) => i.title === "Badminton").map((i) => i.date)).toEqual([
      "2027-01-05",
      "2027-01-12",
      "2027-01-19",
      "2027-01-26",
    ]);
    // A trip that starts in January and ends in February shows in both months.
    expect(jan.items.find((i) => i.title === "Baguio trip")?.endDate).toBe("2027-02-02");
    const feb = await json<Feed>(req(app, "GET", `${base}?from=2027-02-01&to=2027-02-07`, u.headers));
    expect(feb.items.find((i) => i.title === "Baguio trip")?.date).toBe("2027-01-30");
    // Timed items sort after all-day ones on the same day.
    const jan12 = jan.items.filter((i) => i.date === "2027-01-12").map((i) => i.title);
    expect(jan12).toEqual(["Dentist", "Badminton"]);

    // Skip one Tuesday, then delete the whole series.
    expect((await req(app, "DELETE", `${base}/events/${gym.id}?on=2027-01-19`, u.headers)).status).toBe(204);
    const after = await json<Feed>(req(app, "GET", `${base}?from=2027-01-01&to=2027-01-31`, u.headers));
    expect(after.items.filter((i) => i.title === "Badminton").map((i) => i.date)).not.toContain("2027-01-19");
    // Change one Tuesday only: it moves to Wednesday at 20:00 and the rest of the series stays.
    const once = await json<Ev & { title: string; startDate: string; recurrence: string | null }>(
      req(app, "PATCH", `${base}/events/${gym.id}?on=2027-01-26`, u.headers, {
        startDate: "2027-01-27",
        startTime: "20:00",
      }),
    );
    expect(once).toMatchObject({ title: "Badminton", startDate: "2027-01-27", startTime: "20:00", recurrence: null });
    const changed = await json<Feed>(req(app, "GET", `${base}?from=2027-01-01&to=2027-01-31`, u.headers));
    expect(changed.items.filter((i) => i.title === "Badminton").map((i) => i.date)).toEqual([
      "2027-01-05",
      "2027-01-12",
      "2027-01-27",
    ]);
    // The same day can't be split off twice, and a day that isn't a Tuesday isn't part of the repeat.
    for (const day of ["2027-01-26", "2027-01-28"])
      expect(
        (await req(app, "PATCH", `${base}/events/${gym.id}?on=${day}`, u.headers, { startTime: "21:00" })).status,
      ).toBe(400);
    // Changing the repeat clears the skipped days.
    const moved = await json<Ev>(
      req(app, "PATCH", `${base}/events/${gym.id}`, u.headers, { recurrence: "FREQ=WEEKLY;BYDAY=TH" }),
    );
    expect(moved.skipDates).toEqual([]);
    // Switching to all-day drops the times; a patch can't make the end come before the start.
    const allDay = await json<Ev>(req(app, "PATCH", `${base}/events/${gym.id}`, u.headers, { allDay: true }));
    expect(allDay.startTime).toBeNull();
    expect((await req(app, "PATCH", `${base}/events/${trip.id}`, u.headers, { startDate: "2027-02-05" })).status).toBe(
      400,
    );
    expect((await req(app, "DELETE", `${base}/events/${gym.id}`, u.headers)).status).toBe(204);
    expect((await req(app, "GET", `${base}/events/${gym.id}`, u.headers)).status).toBe(404);

    // Range limits.
    expect((await req(app, "GET", `${base}?from=2027-01-01&to=2027-06-01`, u.headers)).status).toBe(400);
    expect((await req(app, "GET", `${base}?from=2027-02-01&to=2027-01-01`, u.headers)).status).toBe(400);
    expect((await req(app, "GET", `${base}?from=9999-01-01&to=9999-01-31`, u.headers)).status).toBe(400);
    expect((await req(app, "POST", `${base}/events`, u.headers, { title: "x", startDate: "0001-01-01" })).status).toBe(
      400,
    );
    expect((await req(app, "POST", `${base}/events`, u.headers, { title: "x", startDate: "2027-02-30" })).status).toBe(
      400,
    );

    // Someone else's workspace and events are out of reach.
    const other = await signUpWithWorkspace(app, `c1o-${uniq()}`);
    expect((await req(app, "GET", `${base}?from=2027-01-01&to=2027-01-31`, other.headers)).status).toBe(404);
    expect(
      (await req(app, "PATCH", `/api/w/${other.personalId}/calendar/events/${trip.id}`, other.headers, { title: "x" }))
        .status,
    ).toBe(404);
  });

  it("shows tasks, repeating tasks, bills and loan payments", async () => {
    const u = await signUpWithWorkspace(app, `c2-${uniq()}`);
    const w = `/api/w/${u.personalId}`;
    await req(app, "POST", `${w}/tasks`, u.headers, { title: "File taxes", dueDate: "2027-01-15", dueTime: "14:00" });
    const done = await json<{ id: string }>(
      req(app, "POST", `${w}/tasks`, u.headers, { title: "Old chore", dueDate: "2027-01-03" }),
    );
    await req(app, "PATCH", `${w}/tasks/${done.id}`, u.headers, { status: "done" });
    await req(app, "POST", `${w}/tasks`, u.headers, {
      title: "Water plants",
      dueDate: "2027-01-04",
      recurrence: "FREQ=WEEKLY;BYDAY=MO",
    });
    await req(app, "POST", `${w}/tasks`, u.headers, { title: "No date" });
    await req(app, "POST", `${w}/money/bills`, u.headers, {
      name: "Meralco",
      amount: 250000,
      recurrence: "FREQ=MONTHLY;BYMONTHDAY=5",
      nextDue: "2027-01-05",
    });
    await req(app, "POST", `${w}/money/loans`, u.headers, {
      name: "Pag-IBIG loan",
      institutionId: "pagibig",
      principal: 10_000_000,
      annualRateBp: 1200,
      termMonths: 12,
      firstDue: "2027-01-20",
    });
    const feed = await json<Feed>(req(app, "GET", `${w}/calendar?from=2027-01-01&to=2027-02-28`, u.headers));
    const of = (t: string) => feed.items.filter((i) => i.title.startsWith(t));
    expect(of("File taxes")[0]).toMatchObject({ kind: "task", date: "2027-01-15", startTime: "14:00" });
    expect(of("Old chore")[0]).toMatchObject({ done: true });
    expect(of("No date")).toHaveLength(0);
    const plants = of("Water plants");
    expect(plants[0]).toMatchObject({ date: "2027-01-04", projected: false });
    expect(plants.length).toBe(8);
    expect(plants.slice(1).every((p) => p.projected)).toBe(true);
    expect(of("Meralco").map((b) => [b.date, b.projected, b.amount])).toEqual([
      ["2027-01-05", false, 250000],
      ["2027-02-05", true, 250000],
    ]);
    expect(of("Pag-IBIG loan").map((l) => [l.kind, l.date, l.title])).toEqual([
      ["loan", "2027-01-20", "Pag-IBIG loan payment 1 of 12"],
      ["loan", "2027-02-20", "Pag-IBIG loan payment 2 of 12"],
    ]);
    // Keys are unique per occurrence, so the client can render them as a list.
    expect(new Set(feed.items.map((i) => i.key)).size).toBe(feed.items.length);
  });

  it("stays bounded with thousands of events and still shows tasks and bills", async () => {
    const u = await signUpWithWorkspace(app, `c4-${uniq()}`);
    const w = `/api/w/${u.personalId}`;
    await db.insert(schema.calendarEvents).values(
      Array.from({ length: 2100 }, (_, i) => ({
        workspaceId: u.personalId,
        createdBy: u.userId,
        title: `Daily ${i}`,
        startDate: "2027-01-01",
        recurrence: "FREQ=DAILY",
      })),
    );
    await req(app, "POST", `${w}/tasks`, u.headers, { title: "File taxes", dueDate: "2027-01-15" });
    await req(app, "POST", `${w}/money/bills`, u.headers, {
      name: "Meralco",
      amount: 250000,
      recurrence: "FREQ=MONTHLY",
      nextDue: "2027-01-05",
    });
    const feed = await json<Feed & { truncated: boolean }>(
      req(app, "GET", `${w}/calendar?from=2027-01-01&to=2027-01-31`, u.headers),
    );
    expect(feed.truncated).toBe(true);
    expect(feed.items.filter((i) => i.kind === "event").length).toBe(2000);
    expect(feed.items.some((i) => i.title === "File taxes")).toBe(true);
    expect(feed.items.some((i) => i.title === "Meralco")).toBe(true);
    // The per-workspace event limit refuses more.
    await db.insert(schema.calendarEvents).values(
      Array.from({ length: 2900 }, (_, i) => ({
        workspaceId: u.personalId,
        createdBy: u.userId,
        title: `One-off ${i}`,
        startDate: "2027-03-01",
      })),
    );
    expect(
      (await req(app, "POST", `${w}/calendar/events`, u.headers, { title: "One more", startDate: "2027-03-02" }))
        .status,
    ).toBe(409);
  });

  it("is shared with workspace members; viewers can read but not write", async () => {
    const owner = await signUpWithWorkspace(app, `c3o-${uniq()}`);
    const viewer = await signUpWithWorkspace(app, `c3v-${uniq()}`);
    const org = await json<{ id: string }>(
      req(app, "POST", "/api/auth/organization/create", owner.headers, { name: "Home", slug: `home-c-${Date.now()}` }),
    );
    await db
      .insert(schema.member)
      .values({ organizationId: org.id, userId: viewer.userId, role: "viewer", createdAt: new Date() });
    const base = `/api/w/${org.id}/calendar`;
    await req(app, "POST", `${base}/events`, owner.headers, { title: "Family dinner", startDate: "2027-01-09" });
    const seen = await json<Feed>(req(app, "GET", `${base}?from=2027-01-01&to=2027-01-31`, viewer.headers));
    expect(seen.items.filter((i) => i.kind !== "holiday").map((i) => i.title)).toEqual(["Family dinner"]);
    expect(
      (await req(app, "POST", `${base}/events`, viewer.headers, { title: "Nope", startDate: "2027-01-09" })).status,
    ).toBe(403);
    // Shared events don't leak into anyone's personal calendar.
    const mine = await json<Feed>(
      req(app, "GET", `/api/w/${owner.personalId}/calendar?from=2027-01-01&to=2027-01-31`, owner.headers),
    );
    expect(mine.items.filter((i) => i.kind !== "holiday")).toHaveLength(0);
  });
});

describe("public holidays", () => {
  it("shows Philippine holidays from the person's timezone, read-only and never as events", async () => {
    const u = await signUpWithWorkspace(app, uniq());
    const base = `/api/w/${u.personalId}/calendar`;
    const dec = await json<Feed>(req(app, "GET", `${base}?from=2027-12-01&to=2027-12-31`, u.headers));
    const hol = dec.items.filter((i) => i.kind === "holiday");
    // Fixed by law (RA 9492 and Proclamation 1427): these dates can't drift with the server's timezone.
    expect(hol.map((i) => i.date)).toEqual(
      expect.arrayContaining(["2027-12-08", "2027-12-24", "2027-12-25", "2027-12-30", "2027-12-31"]),
    );
    expect(hol.find((i) => i.date === "2027-12-25")).toMatchObject({ title: expect.stringMatching(/Christmas/) });
    const mar = await json<Feed>(req(app, "GET", `${base}?from=2027-03-24&to=2027-03-29`, u.headers));
    const days = mar.items.filter((i) => i.kind === "holiday").map((i) => i.date);
    expect(days).toEqual(["2027-03-25", "2027-03-26", "2027-03-27"]); // Holy Week; Easter Sunday isn't one
    // Not a stored event: it can't be opened, moved or deleted through the events API.
    expect((await req(app, "GET", `${base}/events/${hol[0]!.id}`, u.headers)).status).toBeGreaterThanOrEqual(400);
  });
});
