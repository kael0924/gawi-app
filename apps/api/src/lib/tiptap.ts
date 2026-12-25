// Server-side handling of Tiptap JSON: keep only known nodes, marks and attributes, make links safe,
// and pull out plain text. Notes are stored as JSON (never HTML) and rendered only by the editor.

type Node = { type?: unknown; text?: unknown; attrs?: Record<string, unknown>; marks?: unknown[]; content?: unknown[] };

const NODES = new Set([
  "doc",
  "paragraph",
  "heading",
  "text",
  "bulletList",
  "orderedList",
  "listItem",
  "taskList",
  "taskItem",
  "blockquote",
  "codeBlock",
  "horizontalRule",
  "hardBreak",
]);
const MARKS = new Set(["bold", "italic", "strike", "underline", "code", "link"]);
const BLOCKS = new Set(["paragraph", "heading", "listItem", "taskItem", "blockquote", "codeBlock"]);
const MAX_DEPTH = 40;
const MAX_NODES = 20_000;

const safeHref = (h: unknown) => {
  if (typeof h !== "string" || h.length > 2000) return null;
  try {
    const u = new URL(h);
    return ["http:", "https:", "mailto:"].includes(u.protocol) ? u.toString() : null;
  } catch {
    return null;
  }
};

function attrsFor(type: string, a: Record<string, unknown> = {}) {
  if (type === "heading") return { level: [1, 2, 3].includes(a.level as number) ? a.level : 2 };
  if (type === "taskItem") return { checked: a.checked === true };
  if (type === "orderedList")
    return { start: Number.isInteger(a.start) && (a.start as number) > 0 && (a.start as number) < 10000 ? a.start : 1 };
  if (type === "codeBlock")
    return { language: typeof a.language === "string" && /^[\w+-]{1,20}$/.test(a.language) ? a.language : null };
  return undefined;
}

export function sanitizeDoc(input: unknown): { type: "doc"; content: unknown[] } {
  let count = 0;
  const walk = (n: unknown, depth: number): Node | null => {
    if (!n || typeof n !== "object" || depth > MAX_DEPTH || ++count > MAX_NODES) return null;
    const node = n as Node;
    const type = typeof node.type === "string" && NODES.has(node.type) ? node.type : null;
    if (!type || type === "doc") return null;
    if (type === "text") {
      if (typeof node.text !== "string" || node.text.length === 0) return null;
      const marks = (Array.isArray(node.marks) ? node.marks : [])
        .map((m) => {
          const mk = m as { type?: unknown; attrs?: Record<string, unknown> };
          if (typeof mk.type !== "string" || !MARKS.has(mk.type)) return null;
          if (mk.type === "link") {
            const href = safeHref(mk.attrs?.href);
            return href
              ? { type: "link", attrs: { href, target: "_blank", rel: "noopener noreferrer nofollow" } }
              : null;
          }
          return { type: mk.type };
        })
        .filter(Boolean);
      return { type, text: node.text.slice(0, 50_000), ...(marks.length ? { marks } : {}) } as Node;
    }
    const attrs = attrsFor(type, node.attrs);
    const content = Array.isArray(node.content) ? node.content.map((c) => walk(c, depth + 1)).filter(Boolean) : [];
    return { type, ...(attrs ? { attrs } : {}), ...(content.length ? { content } : {}) } as Node;
  };
  const doc = input as Node;
  const content = Array.isArray(doc?.content) ? doc.content.map((c) => walk(c, 1)).filter(Boolean) : [];
  return { type: "doc", content: content as unknown[] };
}

/** Plain text, one line per block. */
export function docText(doc: { content?: unknown[] }): string {
  const lines: string[] = [];
  let line = "";
  const walk = (n: Node) => {
    if (n.type === "text" && typeof n.text === "string") line += n.text;
    else if (n.type === "hardBreak") line += "\n";
    for (const c of (n.content ?? []) as Node[]) walk(c);
    if (
      typeof n.type === "string" &&
      BLOCKS.has(n.type) &&
      !(n.content ?? []).some((c) => BLOCKS.has((c as Node).type as string))
    ) {
      lines.push(line);
      line = "";
    }
  };
  for (const c of (doc.content ?? []) as Node[]) walk(c);
  if (line) lines.push(line);
  return lines
    .map((l) => l.trim())
    .filter(Boolean)
    .join("\n");
}

/** Markdown export (PLAN §7 data export). */
export function docMarkdown(title: string, doc: { content?: unknown[] }): string {
  const inline = (nodes: Node[] = []): string =>
    nodes
      .map((n) => {
        if (n.type === "hardBreak") return "  \n";
        let t = typeof n.text === "string" ? n.text : "";
        for (const m of (n.marks ?? []) as { type: string; attrs?: { href?: string } }[]) {
          if (m.type === "bold") t = `**${t}**`;
          else if (m.type === "italic") t = `_${t}_`;
          else if (m.type === "strike") t = `~~${t}~~`;
          else if (m.type === "code") t = `\`${t}\``;
          else if (m.type === "link") t = `[${t}](${m.attrs?.href ?? ""})`;
        }
        return t;
      })
      .join("");
  const block = (n: Node, indent = ""): string => {
    const kids = (n.content ?? []) as Node[];
    switch (n.type) {
      case "paragraph":
        return indent + inline(kids);
      case "heading":
        return `${"#".repeat((n.attrs?.level as number) ?? 2)} ${inline(kids)}`;
      case "blockquote":
        return kids.map((k) => `> ${block(k)}`).join("\n");
      case "codeBlock":
        return `\`\`\`${(n.attrs?.language as string) ?? ""}\n${inline(kids)}\n\`\`\``;
      case "horizontalRule":
        return "---";
      case "bulletList":
        return kids.map((k) => listItem(k, `${indent}- `, indent)).join("\n");
      case "orderedList":
        return kids
          .map((k, i) => listItem(k, `${indent}${((n.attrs?.start as number) ?? 1) + i}. `, indent))
          .join("\n");
      case "taskList":
        return kids.map((k) => listItem(k, `${indent}- [${k.attrs?.checked ? "x" : " "}] `, indent)).join("\n");
      default:
        return kids.map((k) => block(k, indent)).join("\n");
    }
  };
  const listItem = (n: Node, prefix: string, indent: string) => {
    const [first, ...rest] = (n.content ?? []) as Node[];
    const head = first ? prefix + block(first).trimStart() : prefix.trimEnd();
    return [head, ...rest.map((r) => block(r, `${indent}  `))].join("\n");
  };
  const body = ((doc.content ?? []) as Node[]).map((n) => block(n)).join("\n\n");
  return `# ${title || "Untitled"}\n\n${body}\n`;
}
