"use client";
import { NOTE_TEMPLATES } from "@gawi/validation";
import { useState } from "react";
import { ResponsiveDialog } from "@/components/common/responsive-dialog";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { TEMPLATE_SHAPES } from "./display";

type Key = keyof typeof NOTE_TEMPLATES;

export function TemplateDialog({
  open,
  onOpenChange,
  pending,
  onCreate,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  pending: boolean;
  onCreate: (k: Key) => void;
}) {
  const [pick, setPick] = useState<Key>("meeting");
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title="New from a template"
      description="A starting shape you can change freely."
      footer={
        <Button onClick={() => onCreate(pick)} disabled={pending}>
          Create note
        </Button>
      }
    >
      <ToggleGroup
        type="single"
        value={pick}
        onValueChange={(v) => v && setPick(v as Key)}
        aria-label="Template"
        className="grid w-full gap-2 sm:grid-cols-2"
      >
        {(Object.keys(NOTE_TEMPLATES) as Key[]).map((k) => (
          <ToggleGroupItem
            key={k}
            value={k}
            className="!rounded-lg grid h-auto content-start justify-items-start gap-2 border p-3 text-left data-[state=on]:border-foreground data-[state=on]:bg-transparent data-[state=on]:ring-1 data-[state=on]:ring-foreground"
          >
            <span className="font-medium text-sm">{NOTE_TEMPLATES[k].name}</span>
            <span className="grid gap-1" aria-hidden>
              {TEMPLATE_SHAPES[k]!.length === 0 ? (
                <span className="font-normal text-muted-foreground text-xs">An empty page</span>
              ) : (
                TEMPLATE_SHAPES[k]!.map((line) => (
                  <span key={line} className="flex items-center gap-2 font-normal text-muted-foreground text-xs">
                    <span className="h-1 w-3 rounded-full bg-muted-foreground/40" />
                    {line}
                  </span>
                ))
              )}
            </span>
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </ResponsiveDialog>
  );
}
