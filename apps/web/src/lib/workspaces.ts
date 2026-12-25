"use client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useWorkspace } from "@/components/shell/workspace-context";
import { useQuery } from "@/lib/query";
import { type Me, useMe } from "./api";
import { authClient } from "./auth-client";
import { call, client } from "./client";

export type Role = "owner" | "admin" | "member" | "viewer";
export const ROLE_LABEL: Record<Role, string> = { owner: "Owner", admin: "Admin", member: "Member", viewer: "Viewer" };
export const ROLE_HINT: Record<Role, string> = {
  owner: "Everything, including deleting the workspace",
  admin: "Adds and edits, invites people, changes roles",
  member: "Adds and edits shared money, tasks, notes and goals",
  viewer: "Sees everything, changes nothing",
};
export const roleOf = (r: string): Role => (r.trim() in ROLE_LABEL ? (r.trim() as Role) : "viewer");
export const canManage = (r: string | undefined) => r === "owner" || r === "admin";

/** Better Auth answers { data, error }; turn the error into a thrown Error with its message. */
export async function unwrap<T>(p: Promise<{ data: T | null; error: { message?: string; status?: number } | null }>) {
  const { data, error } = await p;
  if (error) throw Object.assign(new Error(error.message || "Something went wrong"), { status: error.status });
  return data as T;
}

export const useMembers = (ws: string | undefined) =>
  useQuery({
    queryKey: ["members", ws],
    enabled: !!ws,
    queryFn: () => call(client.api.w[":workspaceId"].members.$get({ param: { workspaceId: ws! } })),
  });

export const useInvitations = (ws: string | undefined, enabled: boolean) =>
  useQuery({
    queryKey: ["invitations", ws],
    enabled: !!ws && enabled,
    queryFn: async () =>
      (await unwrap(authClient.organization.listInvitations({ query: { organizationId: ws! } }))).filter(
        (i) => i.status === "pending" && new Date(i.expiresAt) > new Date(),
      ),
  });

// The server lists them only for a verified address.
export const useMyInvitations = () => {
  const verified = useMe().data?.user.emailVerified ?? false;
  return useQuery({
    queryKey: ["my-invitations"],
    enabled: verified,
    queryFn: async () =>
      (await unwrap(authClient.organization.listUserInvitations())).filter(
        (i) => i.status === "pending" && new Date(i.expiresAt) > new Date(),
      ),
  });
};

/** Refreshes the account's workspace list, then switches to `id` (once it is in the list). */
export function useSwitchTo() {
  const qc = useQueryClient();
  const { setWorkspaceId } = useWorkspace();
  return async (id: string) => {
    await qc.invalidateQueries({ queryKey: ["me"] });
    const me = qc.getQueryData<Me>(["me"]);
    if (me?.workspaces.some((w) => w.id === id)) setWorkspaceId(id);
  };
}

const slugify = (name: string) =>
  name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 30) || "workspace";

export function useCreateWorkspace() {
  const switchTo = useSwitchTo();
  return useMutation({
    mutationFn: (name: string) =>
      unwrap(
        authClient.organization.create({
          name,
          slug: `${slugify(name)}-${crypto.randomUUID().slice(0, 8)}`,
          keepCurrentActiveOrganization: true,
        }),
      ),
    onSuccess: async (ws) => {
      if (ws) await switchTo(ws.id);
    },
    onError: (e) => toast.error(e.message),
  });
}

export function useAcceptInvitation() {
  const qc = useQueryClient();
  const switchTo = useSwitchTo();
  return useMutation({
    mutationFn: (invitationId: string) => unwrap(authClient.organization.acceptInvitation({ invitationId })),
    onSuccess: async (r) => {
      qc.invalidateQueries({ queryKey: ["my-invitations"] });
      const id = (r as { member?: { organizationId?: string } } | null)?.member?.organizationId;
      if (id) await switchTo(id);
    },
  });
}

/** The signed-in person's role in a workspace, from the account's list. */
export function useMyRole(ws: string | undefined): Role | undefined {
  const w = useMe().data?.workspaces.find((x) => x.id === ws);
  return w ? roleOf(w.role) : undefined;
}
