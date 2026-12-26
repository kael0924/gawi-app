"use client";
import { Check, GitMerge, Pencil, Trash2, X } from "lucide-react";
import { useState } from "react";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { ResponsiveDialog } from "@/components/common/responsive-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { type NoteTag, useTagActions } from "./api";

const notesText = (n: number) => `${n} ${n === 1 ? "note" : "notes"}`;

export function TagManager({
  open,
  onOpenChange,
  ws,
  tags,
  canEdit,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  ws: string;
  tags: NoteTag[];
  canEdit: boolean;
}) {
  const actions = useTagActions(ws);
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [merging, setMerging] = useState<{ tag: NoteTag; into?: string } | null>(null);
  const [deleting, setDeleting] = useState<NoteTag | null>(null);
  const target = merging?.into ? tags.find((t) => t.id === merging.into) : undefined;

  return (
    <>
      <ResponsiveDialog
        open={open}
        onOpenChange={onOpenChange}
        title="Tags"
        description="Rename, merge or delete tags across your notes."
      >
        {tags.length === 0 ? (
          <p className="py-6 text-center text-muted-foreground text-sm">No tags yet. Add one under a note's title.</p>
        ) : (
          <ul className="grid max-h-[60svh] divide-y overflow-y-auto rounded-md border">
            {tags.map((t) => (
              <li key={t.id} className="flex items-center gap-2 px-3 py-2">
                {editing?.id === t.id ? (
                  <form
                    className="flex flex-1 items-center gap-1"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const name = editing.name.trim();
                      if (name && name !== t.name)
                        actions.rename.mutate({ id: t.id, name }, { onSuccess: () => setEditing(null) });
                      else setEditing(null);
                    }}
                  >
                    <Input
                      autoFocus
                      value={editing.name}
                      maxLength={30}
                      placeholder="Tag name"
                      onChange={(e) => setEditing({ id: t.id, name: e.target.value })}
                      aria-label={`New name for ${t.name}`}
                      className="h-8"
                    />
                    <Button type="submit" size="icon" variant="ghost" aria-label="Save name">
                      <Check />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label="Cancel"
                      onClick={() => setEditing(null)}
                    >
                      <X />
                    </Button>
                  </form>
                ) : (
                  <>
                    <span className="min-w-0 flex-1 truncate text-sm">{t.name}</span>
                    <span className="text-muted-foreground text-xs">{notesText(t.notes)}</span>
                    {canEdit && (
                      <span className="flex">
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label={`Rename ${t.name}`}
                          onClick={() => setEditing({ id: t.id, name: t.name })}
                        >
                          <Pencil />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label={`Merge ${t.name} into another tag`}
                          disabled={tags.length < 2}
                          onClick={() => setMerging({ tag: t })}
                        >
                          <GitMerge />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label={`Delete ${t.name}`}
                          onClick={() => setDeleting(t)}
                        >
                          <Trash2 />
                        </Button>
                      </span>
                    )}
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </ResponsiveDialog>

      <ResponsiveDialog
        open={!!merging}
        onOpenChange={(o) => !o && setMerging(null)}
        title={`Merge “${merging?.tag.name ?? ""}”`}
        description={
          merging
            ? `${notesText(merging.tag.notes)} will move to the tag you pick, and “${merging.tag.name}” will be removed.`
            : undefined
        }
        footer={
          <Button
            disabled={!merging?.into || actions.merge.isPending}
            onClick={() =>
              merging?.into &&
              actions.merge.mutate({ id: merging.tag.id, into: merging.into }, { onSuccess: () => setMerging(null) })
            }
          >
            {target ? `Merge into ${target.name}` : "Merge"}
          </Button>
        }
      >
        <Select value={merging?.into} onValueChange={(into) => merging && setMerging({ ...merging, into })}>
          <SelectTrigger className="w-full" aria-label="Merge into">
            <SelectValue placeholder="Pick a tag" />
          </SelectTrigger>
          <SelectContent>
            {tags
              .filter((t) => t.id !== merging?.tag.id)
              .map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.name}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>
      </ResponsiveDialog>

      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete “${deleting?.name ?? ""}”?`}
        description={deleting ? `It will be removed from ${notesText(deleting.notes)}. The notes themselves stay.` : ""}
        confirmLabel="Delete tag"
        onConfirm={() => deleting && actions.remove.mutate(deleting.id)}
      />
    </>
  );
}
