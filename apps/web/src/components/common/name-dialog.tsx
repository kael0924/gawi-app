"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ResponsiveDialog } from "./responsive-dialog";

/** Small "name it" dialog for creating or renaming lists, tags and the like. */
export function NameDialog({
  open,
  onOpenChange,
  title,
  label = "Name",
  placeholder,
  initial = "",
  submitLabel = "Save",
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  label?: string;
  placeholder?: string;
  initial?: string;
  submitLabel?: string;
  onSubmit: (name: string) => void;
}) {
  const [name, setName] = useState(initial);
  useEffect(() => {
    if (open) setName(initial);
  }, [open, initial]);
  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange} title={title}>
      <form
        className="grid gap-4 pb-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) onSubmit(name.trim());
        }}
      >
        <div className="grid gap-1.5">
          <Label htmlFor="name-dialog">{label}</Label>
          <Input
            id="name-dialog"
            placeholder={placeholder}
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={40}
            autoFocus
          />
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" disabled={!name.trim()}>
            {submitLabel}
          </Button>
        </div>
      </form>
    </ResponsiveDialog>
  );
}
