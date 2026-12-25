"use client";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { StatusPanel } from "@/components/common/status-art";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useMe } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { useQuery } from "@/lib/query";
import { useHydrated } from "@/lib/use-hydrated";
import { ROLE_HINT, ROLE_LABEL, roleOf, unwrap, useAcceptInvitation } from "@/lib/workspaces";

export function VerifyEmailButton({ email, callbackURL }: { email: string; callbackURL: string }) {
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant={sent ? "outline" : "default"}
      size="sm"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await unwrap(authClient.sendVerificationEmail({ email, callbackURL }));
          setSent(true);
          toast.success(`Verification link sent to ${email}`);
        } catch (e) {
          toast.error((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      {sent ? "Send again" : "Send verification link"}
    </Button>
  );
}

export function InviteView() {
  const { id } = useParams<{ id: string }>();
  const hydrated = useHydrated();
  const me = useMe().data;
  const router = useRouter();
  const qc = useQueryClient();
  const accept = useAcceptInvitation();
  const [declining, setDeclining] = useState(false);
  const inv = useQuery({
    queryKey: ["invitation", id],
    retry: false,
    queryFn: () => unwrap(authClient.organization.getInvitation({ query: { id } })),
  });

  if (!hydrated || inv.isPending || !me) return <Skeleton className="mx-auto h-72 w-full max-w-md rounded-xl" />;
  // The server checks the recipient before verification, so this error means "yours, once you verify".
  if (inv.isError && /verification required/i.test(inv.error.message))
    return (
      <div className="mx-auto grid w-full max-w-md gap-4 pt-6">
        <Card className="gap-4 p-6">
          <div>
            <p className="text-muted-foreground text-sm">You've been invited to a shared workspace</p>
            <h1 className="font-semibold text-2xl tracking-tight">Verify your email to see it</h1>
          </div>
          <p className="text-sm">
            We'll send a link to <span className="font-medium">{me.user.email}</span>. Open it, and you'll come back
            here to join. Your Personal workspace stays private.
          </p>
          <div>
            <VerifyEmailButton email={me.user.email} callbackURL={`/invite/${id}`} />
          </div>
        </Card>
      </div>
    );
  if (inv.isError || !inv.data) {
    const notYou = /recipient/i.test(inv.error?.message ?? "");
    return (
      <StatusPanel
        kind={notYou ? "forbidden" : "not-found"}
        title={notYou ? "This invitation is for someone else" : "This invitation isn't available"}
        action={
          <Button asChild variant="outline">
            <Link href="/today">Go to Today</Link>
          </Button>
        }
      >
        {notYou
          ? `You're signed in as ${me.user.email}. Sign in with the address the invitation was sent to.`
          : "It may have expired, been cancelled, or already been used. Ask for a new one."}
      </StatusPanel>
    );
  }
  const i = inv.data;
  const role = roleOf(i.role);
  const verified = me.user.emailVerified;
  return (
    <div className="mx-auto grid w-full max-w-md gap-4 pt-6">
      <Card className="gap-4 p-6">
        <div>
          <p className="text-muted-foreground text-sm">{i.inviterEmail} invited you to</p>
          <h1 className="font-semibold text-2xl tracking-tight">{i.organizationName}</h1>
        </div>
        <p className="text-sm">
          You'll join as <span className="font-medium">{ROLE_LABEL[role].toLowerCase()}</span>:{" "}
          {ROLE_HINT[role].toLowerCase()}. Your Personal workspace stays private.
        </p>
        {!verified ? (
          <div className="grid gap-3 rounded-md border bg-muted/40 p-4">
            <p className="text-sm">
              First, verify <span className="font-medium">{me.user.email}</span> so we know the invitation reached you.
            </p>
            <div>
              <VerifyEmailButton email={me.user.email} callbackURL={`/invite/${id}`} />
            </div>
          </div>
        ) : null}
        {accept.isError && (
          <p role="alert" className="rounded-md bg-danger-bg px-3 py-2 text-destructive text-sm">
            {accept.error.message}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            variant="outline"
            disabled={declining || accept.isPending}
            onClick={async () => {
              setDeclining(true);
              try {
                await unwrap(authClient.organization.rejectInvitation({ invitationId: id }));
                qc.invalidateQueries({ queryKey: ["my-invitations"] });
                toast.success("Invitation declined");
                router.replace("/today");
              } catch (e) {
                toast.error((e as Error).message);
                setDeclining(false);
              }
            }}
          >
            Decline
          </Button>
          <Button
            disabled={!verified || accept.isPending || declining}
            onClick={() =>
              accept.mutate(id, {
                onSuccess: () => {
                  toast.success(`Welcome to ${i.organizationName}`);
                  router.replace("/today");
                },
              })
            }
          >
            Join {i.organizationName}
          </Button>
        </div>
      </Card>
    </div>
  );
}
