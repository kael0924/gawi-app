import { describe, expect, it } from "vitest";
import { docMarkdown, docText, sanitizeDoc } from "../src/lib/tiptap.ts";

describe("tiptap content", () => {
  it("drops unknown nodes, unsafe links and odd attributes", () => {
    const doc = sanitizeDoc({
      type: "doc",
      content: [
        { type: "script", content: [{ type: "text", text: "x" }] },
        { type: "heading", attrs: { level: 9, onclick: "x" }, content: [{ type: "text", text: "Hi" }] },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "bad", marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }] },
            {
              type: "text",
              text: "good",
              marks: [{ type: "link", attrs: { href: "https://example.com" } }, { type: "evil" }],
            },
          ],
        },
      ],
    });
    expect(doc.content).toEqual([
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Hi" }] },
      {
        type: "paragraph",
        content: [
          { type: "text", text: "bad" },
          {
            type: "text",
            text: "good",
            marks: [
              {
                type: "link",
                attrs: { href: "https://example.com/", target: "_blank", rel: "noopener noreferrer nofollow" },
              },
            ],
          },
        ],
      },
    ]);
  });

  it("caps nesting depth", () => {
    let n: Record<string, unknown> = { type: "text", text: "deep" };
    for (let i = 0; i < 200; i++) n = { type: "blockquote", content: [n] };
    expect(() => sanitizeDoc({ type: "doc", content: [n] })).not.toThrow();
  });

  it("extracts text and exports markdown", () => {
    const doc = {
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Ingredients" }] },
        {
          type: "bulletList",
          content: [
            { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Soy sauce" }] }] },
          ],
        },
        {
          type: "taskList",
          content: [
            {
              type: "taskItem",
              attrs: { checked: true },
              content: [
                { type: "paragraph", content: [{ type: "text", text: "Buy pork", marks: [{ type: "bold" }] }] },
              ],
            },
          ],
        },
      ],
    };
    expect(docText(doc)).toBe("Ingredients\nSoy sauce\nBuy pork");
    expect(docMarkdown("Adobo", doc)).toBe("# Adobo\n\n## Ingredients\n\n- Soy sauce\n\n- [x] **Buy pork**\n");
  });
});
