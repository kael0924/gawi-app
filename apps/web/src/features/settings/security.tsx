"use client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Laptop, Smartphone } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { PASSWORD_MIN } from "@/components/auth-form";
import { PasswordInput } from "@/components/common/password-input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { authClient } from "@/lib/auth-client";
import { resyncPush } from "@/lib/push";
import { useQuery } from "@/lib/query";
import { signOutAndLeave } from "@/lib/sign-out";
import { LockedNotesCard } from "./locked-notes";
import { Section, SettingsHeader } from "./parts";
import { TwoFactorSection } from "./two-factor";

/** Browser and system from the user agent, enough to recognise a device. No location lookup. */
export function describeDevice(ua: string | null | undefined) {
  const s = ua ?? "";
  const browser = /Edg\//.test(s)
    ? "Edge"
    : /OPR\//.test(s)
      ? "Opera"
      : /Firefox\//.test(s)
        ? "Firefox"
        : /Chrome\//.test(s)
          ? "Chrome"
          : /Safari\//.test(s)
            ? "Safari"
            : "Browser";
  const os = /iPhone|iPad/.test(s)
    ? "iOS"
    : /Android/.test(s)
      ? "Android"
      : /Mac OS X/.test(s)
        ? "macOS"
        : /Windows/.test(s)
          ? "Windows"
          : /Linux/.test(s)
            ? "Linux"
            : "Unknown system";
  return { label: `${browser} on ${os}`, phone: /iPhone|Android.*Mobile/.test(s) };
}

const when = (d: Date | string) => {
  const ms = Date.now() - new Date(d).getTime();
  if (ms < 2 * 60_000) return "Active now";
  if (ms < 60 * 60_000) return `Active ${Math.round(ms / 60_000)} min ago`;
  if (ms < 24 * 60 * 60_000) return `Active ${Math.round(ms / 3_600_000)} h ago`;
  return `Active ${new Date(d).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`;
};

const fail = (e: { message?: string } | null | undefined, fallback: string) => {
  throw new Error(e?.message || fallback);
};

function PasswordForm() {
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const change = useMutation({
    mutationFn: async (v: { currentPassword: string; newPassword: string }) => {
      const r = await authClient.changePassword({ ...v, revokeOtherSessions: true });
      if (r.error) fail(r.error, "Couldn't change your password");
      await resyncPush(); // this device got a new session; keep its notifications on
    },
    onSuccess: () => {
      toast.success("Password changed. Other devices were signed out.");
      qc.invalidateQueries({ queryKey: ["sessions"] });
    },
  });
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const f = new FormData(form);
        const currentPassword = String(f.get("current"));
        const newPassword = String(f.get("new"));
        if (newPassword !== String(f.get("confirm"))) return setError("The new passwords don't match.");
        if (newPassword === currentPassword) return setError("Pick a password you haven't used here.");
        setError(null);
        change.mutate(
          { currentPassword, newPassword },
          { onSuccess: () => form.reset(), onError: (err) => setError(err.message) },
        );
      }}
    >
      <Section
        title="Password"
        description="Changing it signs you out everywhere else."
        footer={
          <Button type="submit" size="sm" disabled={change.isPending}>
            Change password
          </Button>
        }
      >
        <div className="grid gap-4 px-5 py-4">
          <div className="grid gap-1.5">
            <Label htmlFor="pw-current">Current password</Label>
            <PasswordInput id="pw-current" name="current" autoComplete="current-password" required />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="pw-new">New password</Label>
              <PasswordInput id="pw-new" name="new" autoComplete="new-password" minLength={PASSWORD_MIN} required />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="pw-confirm">Confirm new password</Label>
              <PasswordInput
                id="pw-confirm"
                name="confirm"
                autoComplete="new-password"
                minLength={PASSWORD_MIN}
                required
              />
            </div>
          </div>
          <p className="text-muted-foreground text-xs">
            At least {PASSWORD_MIN} characters. Passwords found in known breaches are refused.
          </p>
          {error && (
            <p role="alert" className="rounded-md bg-danger-bg px-3 py-2 text-destructive text-sm">
              {error}
            </p>
          )}
        </div>
      </Section>
    </form>
  );
}

function Sessions() {
  const qc = useQueryClient();
  const sessions = useQuery({
    queryKey: ["sessions"],
    queryFn: async () => {
      const [list, current] = await Promise.all([authClient.listSessions(), authClient.getSession()]);
      if (list.error) fail(list.error, "Couldn't load your sessions");
      const currentId = current.data?.session.id;
      return (list.data ?? [])
        .map((s) => ({ ...s, current: s.id === currentId }))
        .sort((a, b) => Number(b.current) - Number(a.current) || +new Date(b.updatedAt) - +new Date(a.updatedAt));
    },
  });
  const revoke = useMutation({
    mutationFn: async (s: { token: string; current: boolean }) => {
      if (s.current) {
        await signOutAndLeave();
        return "out";
      }
      const r = await authClient.revokeSession({ token: s.token });
      if (r.error) fail(r.error, "Couldn't sign that device out");
      return "ok";
    },
    onSuccess: (r) => {
      if (r === "out") return;
      toast.success("Signed out on that device");
      qc.invalidateQueries({ queryKey: ["sessions"] });
    },
    onError: (e) => toast.error(e.message),
  });
  const others = useMutation({
    mutationFn: async () => {
      const r = await authClient.revokeOtherSessions();
      if (r.error) fail(r.error, "Couldn't sign the other devices out");
    },
    onSuccess: () => {
      toast.success("Signed out everywhere else");
      qc.invalidateQueries({ queryKey: ["sessions"] });
    },
    onError: (e) => toast.error(e.message),
  });
  const count = sessions.data?.length ?? 0;
  return (
    <Section
      title="Where you're signed in"
      description="Sessions last 14 days unless you sign out. Sign out anything you don't recognise."
      footer={
        count > 1 ? (
          <Button variant="outline" size="sm" onClick={() => others.mutate()} disabled={others.isPending}>
            Sign out all other devices
          </Button>
        ) : undefined
      }
    >
      {sessions.isPending ? (
        <Skeleton className="m-5 h-24" />
      ) : sessions.isError ? (
        <p className="px-5 py-4 text-destructive text-sm">{sessions.error.message}</p>
      ) : (
        sessions.data.map((s) => {
          const d = describeDevice(s.userAgent);
          const Icon = d.phone ? Smartphone : Laptop;
          return (
            <div key={s.id} className="flex items-center gap-3 px-5 py-3.5">
              <Icon className="size-5 shrink-0 text-muted-foreground" />
              <div className="grid min-w-0 flex-1">
                <span className="truncate font-medium text-sm">{d.label}</span>
                <span className="text-muted-foreground text-xs">
                  {s.current ? <span className="font-medium text-[var(--ok)]">This device</span> : when(s.updatedAt)}
                  {" · "}signed in{" "}
                  {new Date(s.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                </span>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => revoke.mutate({ token: s.token, current: s.current })}
                disabled={revoke.isPending}
              >
                Sign out
              </Button>
            </div>
          );
        })
      )}
    </Section>
  );
}

export function SecurityView() {
  return (
    <div className="grid gap-5">
      <SettingsHeader
        title="Security"
        description="Your password, two-step sign-in, locked notes and the devices signed in to your account."
      />
      <PasswordForm />
      <div id="two-factor" className="scroll-mt-20">
        <TwoFactorSection />
      </div>
      <div id="locked-notes" className="scroll-mt-20">
        <LockedNotesCard />
      </div>
      <Sessions />
    </div>
  );
}
