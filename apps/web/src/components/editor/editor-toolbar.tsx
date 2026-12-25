"use client";
import type { Editor } from "@tiptap/react";
import { useEditorState } from "@tiptap/react";
import { Bold, Code, Heading2, Italic, Link2, List, ListChecks, ListOrdered, Quote, Strikethrough } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Separator } from "@/components/ui/separator";
import { Toggle } from "@/components/ui/toggle";

/** Formatting toolbar for the Tiptap editors (notes, diary). Buttons never take focus from the text. */
export function EditorToolbar({ editor }: { editor: Editor }) {
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      strike: e.isActive("strike"),
      code: e.isActive("code"),
      h2: e.isActive("heading", { level: 2 }),
      bullet: e.isActive("bulletList"),
      ordered: e.isActive("orderedList"),
      task: e.isActive("taskList"),
      quote: e.isActive("blockquote"),
      link: e.isActive("link"),
    }),
  });
  const chain = () => editor.chain().focus();
  const item = (pressed: boolean, label: string, Icon: typeof Bold, run: () => void) => (
    <Toggle
      size="sm"
      pressed={pressed}
      onPressedChange={run}
      // Keep focus (and the cursor) in the editor so typing continues with the new format.
      onMouseDown={(e) => e.preventDefault()}
      aria-label={label}
      title={label}
    >
      <Icon />
    </Toggle>
  );
  return (
    <div role="toolbar" aria-label="Formatting" className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto">
      {item(s.bold, "Bold", Bold, () => chain().toggleBold().run())}
      {item(s.italic, "Italic", Italic, () => chain().toggleItalic().run())}
      {item(s.strike, "Strikethrough", Strikethrough, () => chain().toggleStrike().run())}
      {item(s.code, "Code", Code, () => chain().toggleCode().run())}
      <Separator orientation="vertical" className="mx-1 h-5" />
      {item(s.h2, "Heading", Heading2, () => chain().toggleHeading({ level: 2 }).run())}
      {item(s.bullet, "Bulleted list", List, () => chain().toggleBulletList().run())}
      {item(s.ordered, "Numbered list", ListOrdered, () => chain().toggleOrderedList().run())}
      {item(s.task, "Checklist", ListChecks, () => chain().toggleTaskList().run())}
      {item(s.quote, "Quote", Quote, () => chain().toggleBlockquote().run())}
      <LinkButton editor={editor} active={s.link} />
    </div>
  );
}

function LinkButton({ editor, active }: { editor: Editor; active: boolean }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const apply = () => {
    const href = url.trim();
    const chain = editor.chain().focus().extendMarkRange("link");
    if (!href) chain.unsetLink().run();
    else chain.setLink({ href: /^(https?:|mailto:)/i.test(href) ? href : `https://${href}` }).run();
    setOpen(false);
  };
  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) setUrl((editor.getAttributes("link").href as string | undefined) ?? "");
      }}
    >
      <PopoverTrigger asChild>
        <Toggle size="sm" pressed={active} aria-label="Link" title="Link">
          <Link2 />
        </Toggle>
      </PopoverTrigger>
      <PopoverContent className="grid w-72 gap-2" align="start">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            apply();
          }}
        >
          <Input
            autoFocus
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://example.com"
            aria-label="Link address"
          />
          <Button type="submit" size="sm">
            {url.trim() ? "Save" : "Remove"}
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}
