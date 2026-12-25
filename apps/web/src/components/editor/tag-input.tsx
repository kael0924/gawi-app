"use client";
import { X } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";

/** Tag chips with an inline "Add tag" field (Enter or comma adds, Backspace removes the last). */
export function TagInput({
  tags,
  disabled,
  onChange,
  max = 20,
}: {
  tags: string[];
  disabled: boolean;
  onChange: (tags: string[]) => void;
  max?: number;
}) {
  const [draft, setDraft] = useState("");
  const add = () => {
    const name = draft.trim().replace(/^#/, "").slice(0, 30);
    setDraft("");
    if (!name || tags.some((t) => t.toLowerCase() === name.toLowerCase()) || tags.length >= max) return;
    onChange([...tags, name]);
  };
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {tags.map((t) => (
        <Badge key={t} variant="secondary" className="gap-1 overflow-visible font-normal">
          {t}
          {!disabled && (
            <button
              type="button"
              aria-label={`Remove tag ${t}`}
              onClick={() => onChange(tags.filter((x) => x !== t))}
              className="relative -mr-1 rounded-sm text-muted-foreground after:absolute after:-inset-2 hover:text-foreground"
            >
              <X className="size-3" />
            </button>
          )}
        </Badge>
      ))}
      {!disabled && (
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              add();
            } else if (e.key === "Backspace" && !draft && tags.length) onChange(tags.slice(0, -1));
          }}
          onBlur={add}
          placeholder={tags.length ? "Add tag" : "Add a tag"}
          aria-label="Add tag"
          className="h-6 w-24 bg-transparent text-muted-foreground text-sm outline-none placeholder:text-muted-foreground/60"
        />
      )}
    </div>
  );
}
