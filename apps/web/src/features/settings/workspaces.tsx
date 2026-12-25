"use client";
import { useQueryClient } from "@tanstack/react-query";
import { Check, ChevronRight, Minus, Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CreateWorkspaceDialog } from "@/features/workspaces/create-workspace";
import { useMe } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { useHydrated } from "@/lib/use-hydrated";
import { ROLE_LABEL, roleOf, unwrap, useAcceptInvitation, useMyInvitations } from "@/lib/workspaces";
import { Section, SettingsHeader } from "./parts";

const CAN: [string, boolean, boolean, boolean, boolean][] = [
  ["See shared money, tasks, notes and goals", true, true, true, true],
  ["Add and edit them", true, true, true, false],
  ["Invite people and change roles", true, true, false, false],
  ["Rename the workspace", true, true, false, false],
  ["Delete the workspace", true, false, false, false],
];

function MyInvitations() {
  const invites = useMyInvitations();
  const accept = useAcceptInvitation();
  const qc = useQueryClient();
  if (!invites.data?.length) return null;
  return (
    <Section title="Invitations for you">
      {invites.data.map((i) => (
        <div key={i.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
          <span className="grid min-w-0 flex-1 basis-52">
            <span className="font-medium text-sm">
              {(i as { organizationName?: string }).organizationName ?? "A workspace"}
            </span>
            <span className="text-muted-foreground text-sm">As {ROLE_LABEL[roleOf(i.role)].toLowerCase()}</span>
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={async () => {
              try {
                await unwrap(authClient.organization.rejectInvitation({ invitationId: i.id }));
                qc.invalidateQueries({ queryKey: ["my-invitations"] });
              } catch (e) {
                toast.error((e as Error).message);
              }
            }}
          >
            Decline
          </Button>
          <Button size="sm" asChild>
            <Link href={`/invite/${i.id}`}>Open</Link>
          </Button>
        </div>
      ))}
      {accept.isError && <p className="px-5 pb-3 text-destructive text-sm">{accept.error.message}</p>}
    </Section>
  );
}

export function WorkspacesView() {
  const hydrated = useHydrated();
  const loaded = useMe().data;
  const me = hydrated ? loaded : undefined;
  const [creating, setCreating] = useState(false);
  return (
    <div className="grid gap-5">
      <SettingsHeader
        title="Workspaces"
        description="Personal is yours alone. Shared workspaces hold money, tasks, notes and goals you share with others."
      />
      <MyInvitations />
      <Section
        title="Your workspaces"
        footer={
          <Button size="sm" variant="outline" onClick={() => setCreating(true)}>
            <Plus /> New shared workspace
          </Button>
        }
      >
        {!me ? (
          <Skeleton className="m-5 h-14" />
        ) : (
          me.workspaces.map((w) => {
            const personal = w.kind === "personal";
            const body = (
              <>
                <span className="grid size-9 shrink-0 place-items-center rounded-md border bg-muted font-semibold text-sm">
                  {w.name.slice(0, 1).toUpperCase()}
                </span>
                <span className="grid min-w-0 flex-1">
                  <span className="truncate font-medium text-sm">{w.name}</span>
                  <span className="text-muted-foreground text-sm">
                    {personal
                      ? "Private. Health, food and diary live here and are never shared."
                      : "Shared money, tasks, notes and goals."}
                  </span>
                </span>
                <Badge variant="outline">{personal ? "Only you" : ROLE_LABEL[roleOf(w.role)]}</Badge>
              </>
            );
            return personal ? (
              <div key={w.id} className="flex items-center gap-3 px-5 py-3.5">
                {body}
                <span className="size-4" />
              </div>
            ) : (
              <Link
                key={w.id}
                href={`/settings/workspaces/${w.id}`}
                className="flex items-center gap-3 px-5 py-3.5 hover:bg-accent"
              >
                {body}
                <ChevronRight className="size-4 text-muted-foreground" />
              </Link>
            );
          })
        )}
      </Section>
      <Section
        title="What each role can do"
        description="App admins can see who is in a workspace, never what's in it."
      >
        <div className="overflow-x-auto px-2 pb-2">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Can</TableHead>
                {["Owner", "Admin", "Member", "Viewer"].map((r) => (
                  <TableHead key={r} className="text-center">
                    {r}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {CAN.map(([what, ...cells]) => (
                <TableRow key={what}>
                  <TableCell className="whitespace-normal">{what}</TableCell>
                  {cells.map((yes, i) => (
                    <TableCell key={["o", "a", "m", "v"][i]} className="text-center">
                      {yes ? (
                        <Check className="mx-auto size-4" aria-label="Yes" />
                      ) : (
                        <Minus className="mx-auto size-4 text-muted-foreground" aria-label="No" />
                      )}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Section>
      <CreateWorkspaceDialog open={creating} onOpenChange={setCreating} />
    </div>
  );
}
