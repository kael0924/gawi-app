import { schema } from "@gawi/db";
import { describe, expect, it } from "vitest";
import { req, setupApp, signUpWithWorkspace } from "./helpers.ts";

const { app, db } = setupApp();
const uniq = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
const para = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

type Note = {
  id: string;
  title: string;
  preview: string;
  tags: { id: string; name: string }[];
  words: number;
  content: unknown;
};
type Tag = { id: string; name: string; notes: number };

describe("notes", () => {
  it("creates, searches, filters by tag, pins and exports", async () => {
    const u = await signUpWithWorkspace(app, `nt-${uniq()}`);
    const base = `/api/w/${u.personalId}/notes`;
    const adobo = (await (
      await req(app, "POST", base, u.headers, {
        title: "Adobo recipe",
        content: para("Soy sauce, vinegar, garlic"),
        tags: ["Recipes", "family"],
      })
    ).json()) as Note;
    expect(adobo.tags.map((t) => t.name)).toEqual(["family", "Recipes"]);
    expect(adobo.words).toBe(4);
    const trip = (await (
      await req(app, "POST", base, u.headers, { templateId: "trip", tags: ["recipes"] })
    ).json()) as Note;
    expect(trip.title).toBe("Trip plan");
    expect(trip.tags).toHaveLength(1); // "recipes" reused the existing "Recipes" tag

    const search = (await (await req(app, "GET", `${base}?q=vineg`, u.headers)).json()) as Note[];
    expect(search.map((n) => n.id)).toEqual([adobo.id]);
    expect(
      (await (await req(app, "GET", `${base}?q=${encodeURIComponent("&|!:*")}`, u.headers)).json()) as Note[],
    ).toHaveLength(2);

    const recipeTag = adobo.tags.find((t) => t.name === "Recipes")!;
    const tagged = (await (await req(app, "GET", `${base}?tag=${recipeTag.id}`, u.headers)).json()) as Note[];
    expect(tagged).toHaveLength(2);

    await req(app, "PATCH", `${base}/${trip.id}`, u.headers, { pinned: true });
    await req(app, "PATCH", `${base}/${adobo.id}`, u.headers, { content: para("updated") });
    const list = (await (await req(app, "GET", base, u.headers)).json()) as Note[];
    expect(list[0]!.id).toBe(trip.id);
    expect(list[1]!.preview).toBe("updated");

    const md = await req(app, "GET", `${base}/${adobo.id}/export`, u.headers);
    expect(md.headers.get("content-type")).toContain("text/markdown");
    expect(await md.text()).toBe("# Adobo recipe\n\nupdated\n");
  });

  it("strips unsafe content on save", async () => {
    const u = await signUpWithWorkspace(app, `nx-${uniq()}`);
    const base = `/api/w/${u.personalId}/notes`;
    const n = (await (
      await req(app, "POST", base, u.headers, {
        content: {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [{ type: "text", text: "x", marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }] }],
            },
          ],
        },
      })
    ).json()) as Note;
    expect(JSON.stringify(n.content)).not.toContain("javascript");
  });

  it("renames, merges and deletes tags", async () => {
    const u = await signUpWithWorkspace(app, `ng-${uniq()}`);
    const base = `/api/w/${u.personalId}`;
    await req(app, "POST", `${base}/notes`, u.headers, { title: "a", tags: ["Work", "Office"] });
    await req(app, "POST", `${base}/notes`, u.headers, { title: "b", tags: ["Office"] });
    let tags = (await (await req(app, "GET", `${base}/note-tags`, u.headers)).json()) as Tag[];
    const office = tags.find((t) => t.name === "Office")!;
    const work = tags.find((t) => t.name === "Work")!;
    expect(office.notes).toBe(2);
    expect((await req(app, "PATCH", `${base}/note-tags/${office.id}`, u.headers, { name: "work" })).status).toBe(409);
    expect((await req(app, "POST", `${base}/note-tags/${office.id}/merge`, u.headers, { into: work.id })).status).toBe(
      204,
    );
    tags = (await (await req(app, "GET", `${base}/note-tags`, u.headers)).json()) as Tag[];
    expect(tags).toEqual([{ id: work.id, name: "Work", notes: 2 }]);
    expect((await req(app, "DELETE", `${base}/note-tags/${work.id}`, u.headers)).status).toBe(204);
  });

  it("keeps notes and tags inside their workspace", async () => {
    const a = await signUpWithWorkspace(app, `na-${uniq()}`);
    const b = await signUpWithWorkspace(app, `nb-${uniq()}`);
    const n = (await (
      await req(app, "POST", `/api/w/${a.personalId}/notes`, a.headers, { title: "secret", tags: ["x"] })
    ).json()) as Note;
    expect((await req(app, "GET", `/api/w/${a.personalId}/notes`, b.headers)).status).toBe(404);
    expect((await req(app, "GET", `/api/w/${b.personalId}/notes/${n.id}`, b.headers)).status).toBe(404);
    expect((await req(app, "PATCH", `/api/w/${b.personalId}/notes/${n.id}`, b.headers, { title: "x" })).status).toBe(
      404,
    );
    expect((await req(app, "DELETE", `/api/w/${b.personalId}/note-tags/${n.tags[0]!.id}`, b.headers)).status).toBe(404);
    const bt = (await (
      await req(app, "POST", `/api/w/${b.personalId}/notes`, b.headers, { title: "b", tags: ["mine"] })
    ).json()) as Note;
    expect(
      (
        await req(app, "POST", `/api/w/${b.personalId}/note-tags/${bt.tags[0]!.id}/merge`, b.headers, {
          into: n.tags[0]!.id,
        })
      ).status,
    ).toBe(404);
  });

  it("viewers read shared notes but can't write", async () => {
    const owner = await signUpWithWorkspace(app, `no-${uniq()}`);
    const viewer = await signUpWithWorkspace(app, `nv-${uniq()}`);
    const org = (await (
      await req(app, "POST", "/api/auth/organization/create", owner.headers, {
        name: "Home",
        slug: `home-n-${Date.now()}`,
      })
    ).json()) as { id: string };
    await db
      .insert(schema.member)
      .values({ organizationId: org.id, userId: viewer.userId, role: "viewer", createdAt: new Date() });
    await req(app, "POST", `/api/w/${org.id}/notes`, owner.headers, { title: "Groceries" });
    const list = (await (await req(app, "GET", `/api/w/${org.id}/notes`, viewer.headers)).json()) as (Note & {
      lastEditedByName: string;
    })[];
    expect(list[0]!.lastEditedByName).toBe("Test User");
    expect((await req(app, "POST", `/api/w/${org.id}/notes`, viewer.headers, { title: "x" })).status).toBe(403);
  });
});
