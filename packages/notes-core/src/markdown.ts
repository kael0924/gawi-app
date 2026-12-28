type Node = { type?: unknown; text?: unknown; attrs?: Record<string, unknown>; marks?: unknown[]; content?: unknown[] };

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
