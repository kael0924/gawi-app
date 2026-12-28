import { describe, expect, it } from "vitest";
import { docMarkdown } from "../src/index.ts";

const t = (text: string, marks?: unknown[]) => ({ type: "text", text, ...(marks ? { marks } : {}) });
const p = (...content: unknown[]) => ({ type: "paragraph", content });

// Expected strings were captured from the original apps/api implementation before it moved.
describe("docMarkdown", () => {
  it("renders a heading with nested bullet and ordered lists", () => {
    const doc = {
      content: [
        { type: "heading", attrs: { level: 1 }, content: [t("Shopping")] },
        {
          type: "bulletList",
          content: [
            { type: "listItem", content: [p(t("Rice"))] },
            {
              type: "listItem",
              content: [
                p(t("Eggs")),
                {
                  type: "orderedList",
                  attrs: { start: 3 },
                  content: [{ type: "listItem", content: [p(t("Brown"))] }],
                },
              ],
            },
          ],
        },
      ],
    };
    expect(docMarkdown("Groceries", doc)).toBe("# Groceries\n\n# Shopping\n\n- Rice\n- Eggs\n  3. Brown\n");
  });

  it("renders task lists with marks and an untitled note", () => {
    const doc = {
      content: [
        {
          type: "taskList",
          content: [
            { type: "taskItem", attrs: { checked: true }, content: [p(t("Done"))] },
            {
              type: "taskItem",
              attrs: { checked: false },
              content: [p(t("Todo", [{ type: "italic" }, { type: "strike" }]))],
            },
          ],
        },
      ],
    };
    expect(docMarkdown("", doc)).toBe("# Untitled\n\n- [x] Done\n- [ ] ~~_Todo_~~\n");
  });

  it("renders links, inline code, code blocks, quotes and rules", () => {
    const doc = {
      content: [
        p(
          t("see "),
          t("docs", [{ type: "link", attrs: { href: "https://example.com" } }, { type: "bold" }]),
          { type: "hardBreak" },
          t("x", [{ type: "code" }]),
        ),
        { type: "codeBlock", attrs: { language: "ts" }, content: [t("const a = 1;")] },
        { type: "blockquote", content: [p(t("quote"))] },
        { type: "horizontalRule" },
      ],
    };
    expect(docMarkdown("Links", doc)).toBe(
      "# Links\n\nsee **[docs](https://example.com)**  \n`x`\n\n```ts\nconst a = 1;\n```\n\n> quote\n\n---\n",
    );
  });
});
