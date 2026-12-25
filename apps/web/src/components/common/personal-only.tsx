"use client";
import { useWorkspace } from "@/components/shell/workspace-context";
import { Button } from "@/components/ui/button";
import { StatusArt } from "./status-art";

/** Shown when a personal-only module (trackers, food, diary) is opened in a shared workspace. */
export function PersonalOnly({ what }: { what: string }) {
  const { workspaces, setWorkspaceId } = useWorkspace();
  const personal = workspaces.find((w) => w.kind === "personal");
  return (
    <div className="mx-auto grid max-w-md place-items-center gap-3 rounded-lg border border-dashed px-6 py-14 text-center">
      <StatusArt kind="forbidden" className="mb-1 w-24" />
      <p className="font-medium">{what} are personal</p>
      <p className="text-muted-foreground text-sm">
        Health, food and diary entries stay in your own workspace and are never shared with other members.
      </p>
      {personal && (
        <Button size="sm" variant="outline" onClick={() => setWorkspaceId(personal.id)}>
          Switch to Personal
        </Button>
      )}
    </div>
  );
}
