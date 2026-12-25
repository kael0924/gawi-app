"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ResponsiveDialog } from "@/components/common/responsive-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCreateWorkspace } from "@/lib/workspaces";

export function CreateWorkspaceDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const [name, setName] = useState("");
  const create = useCreateWorkspace();
  const router = useRouter();
  const submit = () =>
    create.mutate(name.trim(), {
      onSuccess: (ws) => {
        onOpenChange(false);
        setName("");
        toast.success(`${ws?.name ?? "Workspace"} is ready. Invite people next.`);
        if (ws) router.push(`/settings/workspaces/${ws.id}`);
      },
    });
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title="New shared workspace"
      description="For money, tasks, notes and goals you share with family or housemates. Health, food and diary stay in Personal."
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={!name.trim() || create.isPending} onClick={submit}>
            Create workspace
          </Button>
        </>
      }
    >
      <form
        className="grid gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim() && !create.isPending) submit();
        }}
      >
        <Label htmlFor="ws-name">Name</Label>
        <Input
          id="ws-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={60}
          placeholder="Santos Home"
          autoFocus
        />
      </form>
    </ResponsiveDialog>
  );
}
