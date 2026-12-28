"use client";
// Export a locked note (design: locked-notes.html, export). The server can't read a locked note, so the Markdown
// file is made here in the browser from the open note, and only while it is open.
import { docMarkdown } from "@gawi/notes-core";
import { Download, Monitor, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { ResponsiveDialog } from "@/components/common/responsive-dialog";
import { Button } from "@/components/ui/button";
import type { TiptapDoc } from "./lock-store";
import { btn, Point, Warn } from "./parts";

/** The same file name rule the server export uses. */
export const exportFileName = (title: string) =>
  `${
    (title || "note")
      .replace(/[^\w\- ]+/g, "")
      .trim()
      .slice(0, 80) || "note"
  }.md`;

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/markdown;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  // Give the download a moment to start before the readable copy is dropped from memory.
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** "Export a readable copy?" for an open locked note. */
export function ExportSheet({
  open,
  onOpenChange,
  title,
  getDoc,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  getDoc: () => TiptapDoc | null;
}) {
  const name = title || "Untitled";
  const save = () => {
    const doc = getDoc();
    if (!doc) return;
    const file = exportFileName(title);
    download(file, docMarkdown(title, doc as { content?: unknown[] }));
    onOpenChange(false);
    toast(`Saved ${file} to this device`);
  };
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Export a readable copy?"
      description={`"${name}" will be saved as a Markdown file on this device.`}
      footer={
        <>
          <Button variant="outline" className={btn} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button className={btn} onClick={save} data-testid="export-save">
            <Download /> Save .md file
          </Button>
        </>
      }
    >
      <div className="grid gap-2.5 text-sm">
        <Point icon={<Monitor />}>
          <b>Made on this device.</b> The readable text never goes to Gawi's servers.
        </Point>
        <Point icon={<TriangleAlert />}>
          <b>Keep the file somewhere safe</b>, and delete it from Downloads when you're done.
        </Point>
      </div>
      <Warn>
        <span>
          <b className="font-medium">This file isn't encrypted.</b> Anyone who opens it can read it.
        </span>
      </Warn>
    </ResponsiveDialog>
  );
}

/** Export asked for while locked notes are locked: unlock first. Unlock moves focus to the passphrase field. */
export function UnlockToExport({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Unlock to export"
      description="A locked note can only be turned into a Markdown file on your device, while it is open."
      footer={
        <>
          <Button variant="outline" className={btn} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            className={btn}
            onClick={() => {
              onOpenChange(false);
              // After the dialog has closed and given focus back.
              window.setTimeout(() => document.getElementById("ln-unlock")?.focus(), 250);
            }}
          >
            Unlock
          </Button>
        </>
      }
    >
      {null}
    </ResponsiveDialog>
  );
}
