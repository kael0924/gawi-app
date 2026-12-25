"use client";
import { useQuery } from "@tanstack/react-query";
import { Check, Minus } from "lucide-react";
import { initials } from "@/components/shell/app-sidebar";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useMe, type Workspace } from "@/lib/api";
import { call, client } from "@/lib/client";
import { Section, SettingsHeader } from "./parts";

const ROLE: Record<string, string> = { owner: "Owner", admin: "Admin", member: "Member", viewer: "Viewer" };
const CAN: [string, boolean, boolean, boolean, boolean][] = [
  ["View shared items", true, true, true, true],
  ["Add and edit items", true, true, true, false],
  ["Invite people and change roles", true, true, false, false],
  ["Delete the workspace", true, false, false, false],
];

const useMembers = (ws: string) =>
  useQuery({
    queryKey: ["members", ws],
    queryFn: () => call(client.api.w[":workspaceId"].members.$get({ param: { workspaceId: ws } })),
  });

function Members({ ws }: { ws: Workspace }) {
  const members = useMembers(ws.id);
  const me = useMe().data?.user.id;
  return (
    <Section
      title={`${ws.name} members`}
      description={members.data ? `${members.data.length} member${members.data.length === 1 ? "" : "s"}` : undefined}
    >
      {members.isPending ? (
        <Skeleton className="m-5 h-16" />
      ) : (
        <ul className="divide-y">
          {members.data?.map((m) => (
            <li key={m.id} className="flex items-center gap-3 px-5 py-3">
              <span className="grid size-8 place-items-center rounded-full border bg-muted font-semibold text-fg-2 text-xs">
                {initials(m.name)}
              </span>
              <span className="min-w-0 flex-1 truncate text-sm">
                {m.name}
                {m.id === me && <span className="text-muted-foreground"> (you)</span>}
              </span>
              <Badge variant="outline">{ROLE[m.role.trim()] ?? m.role}</Badge>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

export function WorkspacesView() {
  const me = useMe().data;
  const shared = me?.workspaces.filter((w) => w.kind !== "personal") ?? [];
  return (
    <div className="grid gap-5">
      <SettingsHeader
        title="Workspaces"
        description="Personal is yours alone. Shared workspaces hold money, tasks, notes and goals you share with others."
      />
      <Section title="Your workspaces">
        {!me ? (
          <Skeleton className="m-5 h-14" />
        ) : (
          me.workspaces.map((w) => (
            <div key={w.id} className="flex items-center gap-3 px-5 py-3.5">
              <span className="grid size-9 shrink-0 place-items-center rounded-md border bg-muted font-semibold text-sm">
                {w.name.slice(0, 1).toUpperCase()}
              </span>
              <span className="grid min-w-0 flex-1">
                <span className="font-medium text-sm">{w.name}</span>
                <span className="text-muted-foreground text-sm">
                  {w.kind === "personal"
                    ? "Private. Health, food and diary live here and are never shared."
                    : "Shared money, tasks, notes and goals."}
                </span>
              </span>
              <Badge variant="outline">{w.kind === "personal" ? "Only you" : (ROLE[w.role.trim()] ?? w.role)}</Badge>
            </div>
          ))
        )}
      </Section>
      {shared.map((w) => (
        <Members key={w.id} ws={w} />
      ))}
      <Section
        title="What each role can do"
        description="Admins see who is in a workspace, never your diary, notes or money in Personal."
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
    </div>
  );
}
