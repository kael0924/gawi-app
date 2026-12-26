"use client";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, Copy } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ResponsiveDialog } from "@/components/common/responsive-dialog";
import { WorkspaceManageSkeleton } from "@/components/common/skeletons";
import { StatusPanel } from "@/components/common/status-art";
import { PersonAvatar, WorkspaceMark } from "@/components/shell/avatars";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { removePicture } from "@/features/files/api";
import { PicturePicker } from "@/features/files/picture-picker";
import { VerifyEmailButton } from "@/features/workspaces/invite-view";
import { useMe } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { useHydrated } from "@/lib/use-hydrated";
import {
  canManage,
  ROLE_HINT,
  ROLE_LABEL,
  type Role,
  roleOf,
  unwrap,
  useInvitations,
  useMembers,
  useMyRole,
} from "@/lib/workspaces";
import { Row, Section } from "./parts";

const inviteUrl = (id: string) => `${window.location.origin}/invite/${id}`;
const copy = (text: string, what: string) =>
  navigator.clipboard.writeText(text).then(
    () => toast.success(`${what} copied`),
    () => toast.error("Couldn't copy. Select the text and copy it instead."),
  );
const failed = (e: unknown) => toast.error((e as Error).message);

function RoleSelect({
  value,
  options,
  onChange,
  label,
  disabled,
}: {
  value: Role;
  options: Role[];
  onChange: (r: Role) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as Role)} disabled={disabled}>
      <SelectTrigger size="sm" className="w-28" aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end">
        {options.map((r) => (
          <SelectItem key={r} value={r}>
            {ROLE_LABEL[r]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function Rename({ ws, name }: { ws: string; name: string }) {
  const qc = useQueryClient();
  const [value, setValue] = useState(name);
  const [busy, setBusy] = useState(false);
  useEffect(() => setValue(name), [name]);
  const dirty = value.trim() && value.trim() !== name;
  return (
    <form
      className="flex flex-wrap items-end gap-2 px-5 py-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!dirty) return;
        setBusy(true);
        try {
          await unwrap(authClient.organization.update({ organizationId: ws, data: { name: value.trim() } }));
          await qc.invalidateQueries({ queryKey: ["me"] });
          toast.success("Workspace renamed");
        } catch (err) {
          failed(err);
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="grid min-w-0 flex-1 basis-56 gap-1.5">
        <Label htmlFor="ws-rename">Name</Label>
        <Input
          id="ws-rename"
          placeholder="Santos Home"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          maxLength={60}
        />
      </div>
      <Button type="submit" size="sm" variant="outline" disabled={!dirty || busy}>
        Save
      </Button>
    </form>
  );
}

function Invite({ ws, myRole }: { ws: string; myRole: Role }) {
  const qc = useQueryClient();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("member");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<{ id: string; email: string } | null>(null);
  const options: Role[] = myRole === "owner" ? ["admin", "member", "viewer"] : ["member", "viewer", "admin"];
  const me = useMe().data;
  if (me && !me.user.emailVerified)
    return (
      <Section title="Invite someone" description="Invites are sent by email, so verify your own email first.">
        <div className="px-5 py-4">
          <VerifyEmailButton email={me.user.email} callbackURL={`/settings/workspaces/${ws}`} />
        </div>
      </Section>
    );
  return (
    <Section
      title="Invite someone"
      description="We email them a link, and they sign in with that address to join. You can also copy the link and send it yourself."
    >
      <form
        className="flex flex-wrap items-end gap-2 px-5 py-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            const inv = await unwrap(
              authClient.organization.inviteMember({ email: email.trim(), role: role as "member", organizationId: ws }),
            );
            if (inv) setSent({ id: inv.id, email: inv.email });
            setEmail("");
            qc.invalidateQueries({ queryKey: ["invitations", ws] });
          } catch (err) {
            failed(err);
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="grid min-w-0 flex-1 basis-56 gap-1.5">
          <Label htmlFor="inv-email">Email</Label>
          <Input
            id="inv-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@example.com"
          />
        </div>
        <div className="grid gap-1.5">
          <Label>Role</Label>
          <RoleSelect value={role} options={options} onChange={setRole} label="Role for the invite" />
        </div>
        <Button type="submit" size="sm" disabled={busy || !email.trim()}>
          Invite
        </Button>
      </form>
      <p className="px-5 pb-3 text-muted-foreground text-xs">
        {ROLE_LABEL[role]}: {ROLE_HINT[role]}.
      </p>
      {sent && (
        <div className="grid gap-2 border-t bg-muted/40 px-5 py-3">
          <p className="text-sm">
            Invitation emailed to <span className="font-medium">{sent.email}</span>. The link, if they can't find it:
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-md border bg-background px-2 py-1.5 font-mono text-xs">
              {inviteUrl(sent.id)}
            </code>
            <Button size="sm" variant="outline" onClick={() => copy(inviteUrl(sent.id), "Invite link")}>
              <Copy /> Copy link
            </Button>
          </div>
        </div>
      )}
    </Section>
  );
}

function Pending({ ws }: { ws: string }) {
  const qc = useQueryClient();
  const invites = useInvitations(ws, true);
  if (!invites.data?.length) return null;
  return (
    <Section title="Waiting to join" description="Invitations last 7 days.">
      {invites.data.map((i) => (
        <div key={i.id} className="flex flex-wrap items-center gap-2 px-5 py-3">
          <span className="grid min-w-0 flex-1 basis-48">
            <span className="truncate text-sm">{i.email}</span>
            <span className="text-muted-foreground text-xs">
              {ROLE_LABEL[roleOf(i.role)]} · until{" "}
              {new Date(i.expiresAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
            </span>
          </span>
          <Button size="sm" variant="ghost" onClick={() => copy(inviteUrl(i.id), "Invite link")}>
            <Copy /> Link
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={async () => {
              try {
                await unwrap(authClient.organization.cancelInvitation({ invitationId: i.id }));
                qc.invalidateQueries({ queryKey: ["invitations", ws] });
                toast.success("Invitation cancelled");
              } catch (err) {
                failed(err);
              }
            }}
          >
            Cancel
          </Button>
        </div>
      ))}
    </Section>
  );
}

function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  action,
  confirmText,
  run,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  description: string;
  action: string;
  confirmText?: string;
  run: () => Promise<void>;
}) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const ok = !confirmText || typed.trim() === confirmText;
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) setTyped("");
      }}
      title={title}
      description={description}
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={!ok || busy}
            onClick={async () => {
              setBusy(true);
              try {
                await run();
              } catch (e) {
                failed(e);
              } finally {
                setBusy(false);
              }
            }}
          >
            {action}
          </Button>
        </>
      }
    >
      {confirmText ? (
        <div className="grid gap-1.5">
          <Label htmlFor="confirm-name">
            Type <span className="font-semibold">{confirmText}</span> to confirm
          </Label>
          <Input
            id="confirm-name"
            placeholder={confirmText}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            autoComplete="off"
          />
        </div>
      ) : (
        <span />
      )}
    </ResponsiveDialog>
  );
}

export function WorkspaceManageView({ id }: { id: string }) {
  const hydrated = useHydrated();
  const me = useMe().data;
  const ws = me?.workspaces.find((w) => w.id === id);
  const myRole = useMyRole(id);
  const members = useMembers(ws && ws.kind !== "personal" ? id : undefined);
  const qc = useQueryClient();
  const router = useRouter();
  const [confirm, setConfirm] = useState<"leave" | "delete" | { remove: { memberId: string; name: string } } | null>(
    null,
  );
  const manager = canManage(myRole);
  const owners = members.data?.filter((m) => roleOf(m.role) === "owner").length ?? 0;

  const leaveAfter = async (message: string) => {
    setConfirm(null);
    await qc.invalidateQueries({ queryKey: ["me"] });
    toast.success(message);
    router.replace("/settings/workspaces");
  };

  const back = (
    <Link
      href="/settings/workspaces"
      className="inline-flex items-center gap-1 text-muted-foreground text-sm hover:text-foreground"
    >
      <ChevronLeft className="size-4" /> Workspaces
    </Link>
  );
  if (!hydrated || !me) return <WorkspaceManageSkeleton />;
  if (!ws || ws.kind === "personal")
    return (
      <div className="grid gap-4">
        {back}
        <StatusPanel kind="not-found" title="Workspace not found">
          You aren't in this workspace, or it was deleted.
        </StatusPanel>
      </div>
    );

  return (
    <div className="grid gap-5">
      <div>
        {back}
        <h1 className="mt-2 font-semibold text-2xl tracking-tight">{ws.name}</h1>
        <p className="text-muted-foreground text-sm">
          Shared workspace · you're {ROLE_LABEL[myRole ?? "viewer"].toLowerCase()}
        </p>
      </div>
      {manager && (
        <Section title="Details">
          <div className="border-b px-5 py-4">
            <PicturePicker
              preview={<WorkspaceMark name={ws.name} logo={ws.logo} className="size-16 rounded-2xl text-2xl" />}
              hasPicture={Boolean(ws.logo)}
              url={`/api/w/${id}/files/image`}
              onRemove={() => removePicture(`/api/w/${id}/files/image`)}
              label="Add a picture"
              hint="Shown to members in the workspace switcher. A team logo or a photo of the place works well."
            />
          </div>
          <Rename ws={id} name={ws.name} />
        </Section>
      )}
      <Section title="Members" description={members.data ? `${members.data.length} of 20 people` : undefined}>
        {members.isPending ? (
          <Skeleton className="m-5 h-24" />
        ) : (
          members.data?.map((m) => {
            const role = roleOf(m.role);
            const self = m.id === me.user.id;
            // Owners manage anyone; admins manage everyone but owners. Nobody changes their own role here.
            const editable = !self && (myRole === "owner" || (myRole === "admin" && role !== "owner"));
            const options: Role[] =
              myRole === "owner" ? ["owner", "admin", "member", "viewer"] : ["admin", "member", "viewer"];
            return (
              <div key={m.memberId} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <PersonAvatar name={m.name} image={m.image} className="text-xs" />
                <span className="grid min-w-0 flex-1 basis-40">
                  <span className="truncate text-sm">
                    {m.name}
                    {self && <span className="text-muted-foreground"> (you)</span>}
                  </span>
                  {m.email && <span className="truncate text-muted-foreground text-xs">{m.email}</span>}
                </span>
                {editable ? (
                  <>
                    <RoleSelect
                      value={role}
                      options={options}
                      label={`Role for ${m.name}`}
                      onChange={async (next) => {
                        try {
                          await unwrap(
                            authClient.organization.updateMemberRole({
                              memberId: m.memberId,
                              role: next as "member",
                              organizationId: id,
                            }),
                          );
                          qc.invalidateQueries({ queryKey: ["members", id] });
                          toast.success(`${m.name} is now ${ROLE_LABEL[next].toLowerCase()}`);
                        } catch (e) {
                          failed(e);
                        }
                      }}
                    />
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setConfirm({ remove: { memberId: m.memberId, name: m.name } })}
                    >
                      Remove
                    </Button>
                  </>
                ) : (
                  <Badge variant="outline">{ROLE_LABEL[role]}</Badge>
                )}
              </div>
            );
          })
        )}
      </Section>
      {manager && myRole && <Invite ws={id} myRole={myRole} />}
      {manager && <Pending ws={id} />}
      <Section title="Leave or delete">
        {myRole === "owner" && owners <= 1 ? (
          <Row
            label="Leave workspace"
            hint="You're the only owner. Make someone else an owner first, or delete the workspace."
            control={
              <Button size="sm" variant="outline" disabled>
                Leave
              </Button>
            }
            muted
          />
        ) : (
          <Row
            label="Leave workspace"
            hint="You'll lose access. What you added stays for the others."
            control={
              <Button size="sm" variant="outline" onClick={() => setConfirm("leave")}>
                Leave
              </Button>
            }
          />
        )}
        {myRole === "owner" && (
          <Row
            label="Delete workspace"
            hint="Deletes everything in it for everyone: money, tasks, notes and goals. This can't be undone."
            control={
              <Button size="sm" variant="destructive" onClick={() => setConfirm("delete")}>
                Delete
              </Button>
            }
          />
        )}
      </Section>

      <ConfirmDialog
        open={confirm === "leave"}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={`Leave ${ws.name}?`}
        description="You'll need a new invitation to come back."
        action="Leave"
        run={async () => {
          await unwrap(authClient.organization.leave({ organizationId: id }));
          await leaveAfter(`You left ${ws.name}`);
        }}
      />
      <ConfirmDialog
        open={confirm === "delete"}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={`Delete ${ws.name}?`}
        description="Everything in it is deleted for every member."
        action="Delete workspace"
        confirmText={ws.name}
        run={async () => {
          await unwrap(authClient.organization.delete({ organizationId: id }));
          await leaveAfter(`${ws.name} was deleted`);
        }}
      />
      <ConfirmDialog
        open={typeof confirm === "object" && confirm !== null}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={`Remove ${typeof confirm === "object" && confirm ? confirm.remove.name : ""}?`}
        description="They lose access right away. What they added stays."
        action="Remove"
        run={async () => {
          if (typeof confirm !== "object" || !confirm) return;
          await unwrap(
            authClient.organization.removeMember({ memberIdOrEmail: confirm.remove.memberId, organizationId: id }),
          );
          qc.invalidateQueries({ queryKey: ["members", id] });
          toast.success(`${confirm.remove.name} was removed`);
          setConfirm(null);
        }}
      />
    </div>
  );
}

export function WorkspaceManageRoute() {
  const { id } = useParams<{ id: string }>();
  return <WorkspaceManageView id={id} />;
}
