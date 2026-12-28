/**
 * The recovery kit, made in the browser only. The phrase is never sent to Gawi or stored: "Copy words" puts it on
 * the clipboard, and the PDF is the browser's own Print → Save as PDF of a page this module adds for the moment
 * the print dialog is open, then removes.
 */

const KIT_ID = "gawi-recovery-kit";

const today = () => new Date().toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });

/** Copies the 12 words. Resolves false when the browser refuses (no permission, not a secure page). */
export async function copyRecoveryWords(phrase: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(phrase);
    return true;
  } catch {
    return false;
  }
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string, style?: string) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (style) node.setAttribute("style", style);
  return node;
}

const PRINT_CSS = `
#${KIT_ID} { display: none; }
@media print {
  @page { margin: 18mm; }
  body > :not(#${KIT_ID}) { display: none !important; }
  html, body { background: #fff !important; }
  #${KIT_ID} { display: block !important; color: #000; background: #fff; font-family: var(--font-geist-sans, system-ui, sans-serif); }
}`;

/**
 * Opens the print dialog with a one-page kit: the 12 numbered words, the date and what to do with it. The person
 * picks "Save as PDF" (or a printer). Text is set with textContent only, never parsed as HTML.
 */
export function printRecoveryKit(phrase: string): void {
  document.getElementById(KIT_ID)?.remove();
  const style = el("style");
  style.textContent = PRINT_CSS;

  const kit = el("div");
  kit.id = KIT_ID;
  kit.append(
    el("h1", "Gawi recovery kit", "font-size:22pt;margin:0 0 4pt;font-weight:600"),
    el("p", `Locked notes · made ${today()}`, "margin:0 0 18pt;font-size:11pt;color:#444"),
    el(
      "p",
      "These 12 words open your locked notes if you forget your passphrase. Gawi does not keep a copy and can't send them to you again.",
      "font-size:11pt;margin:0 0 14pt;max-width:46em",
    ),
  );
  const grid = el(
    "ol",
    undefined,
    "display:grid;grid-template-columns:repeat(3,1fr);gap:8pt;list-style:none;padding:0;margin:0 0 18pt",
  );
  phrase.split(" ").forEach((w, i) => {
    const li = el(
      "li",
      undefined,
      "border:1pt solid #999;border-radius:5pt;padding:8pt 10pt;font:13pt ui-monospace,SFMono-Regular,Menlo,monospace",
    );
    li.append(el("span", `${i + 1}`, "color:#666;font-size:10pt;display:inline-block;width:20pt"), w);
    grid.append(li);
  });
  kit.append(grid);
  const tips = el("ul", undefined, "font-size:10.5pt;margin:0;padding-left:14pt;line-height:1.5");
  for (const t of [
    "Keep this page somewhere safe and offline, like a drawer at home. Not in Gawi, not in your email.",
    "Anyone with these words can open your locked notes.",
    "To use them: open a locked note, choose Forgot passphrase?, and type the words in order.",
  ])
    tips.append(el("li", t));
  kit.append(tips);

  document.body.append(style, kit);
  const title = document.title;
  document.title = "gawi-recovery-kit"; // the file name most browsers suggest for Save as PDF

  let done = false;
  const cleanup = () => {
    if (done) return;
    done = true;
    window.removeEventListener("afterprint", cleanup);
    document.title = title;
    kit.remove();
    style.remove();
  };
  window.addEventListener("afterprint", cleanup);
  window.print();
  // Some browsers return from print() before the dialog closes and never fire afterprint: clean up anyway.
  window.setTimeout(cleanup, 60_000);
}
