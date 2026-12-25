"use client";
import { useQueryClient } from "@tanstack/react-query";
import { Copy, Download } from "lucide-react";
import { type ReactNode, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { QrCode } from "@/components/common/qr-code";
import { ResponsiveDialog } from "@/components/common/responsive-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useMe } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { resyncPush } from "@/lib/push";
import { Row, Section } from "./parts";

type Step = { kind: "password" } | { kind: "scan"; uri: string; codes: string[] } | { kind: "codes"; codes: string[] };

const secretOf = (uri: string) => new URL(uri).searchParams.get("secret") ?? "";
const grouped = (s: string) => s.replace(/(.{4})/g, "$1 ").trim();

function ErrorNote({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-md bg-danger-bg px-3 py-2 text-destructive text-sm">
      {children}
    </p>
  );
}

function BackupCodes({ codes }: { codes: string[] }) {
  const text = codes.join("\n");
  return (
    <div className="grid gap-3">
      <p className="text-muted-foreground text-sm">
        Keep these somewhere safe, like a password manager. If you lose your phone, each code signs you in once. They
        won't be shown again.
      </p>
      <ul className="grid grid-cols-2 gap-x-6 gap-y-1.5 rounded-md border bg-muted/40 px-4 py-3 font-mono text-sm tabular-nums">
        {codes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => navigator.clipboard.writeText(text).then(() => toast.success("Backup codes copied"))}
        >
          <Copy /> Copy
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            const url = URL.createObjectURL(new Blob([`Gawi backup codes\n\n${text}\n`], { type: "text/plain" }));
            Object.assign(document.createElement("a"), { href: url, download: "gawi-backup-codes.txt" }).click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
          }}
        >
          <Download /> Download
        </Button>
      </div>
    </div>
  );
}

/** Turn on: password, then scan and confirm a code, then save the backup codes. */
function TurnOn({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const [step, setStep] = useState<Step>({ kind: "password" });
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const close = (o: boolean) => {
    onOpenChange(o);
    if (!o) {
      setStep({ kind: "password" });
      setValue("");
      setError(null);
    }
  };
  async function submit() {
    setBusy(true);
    setError(null);
    try {
      if (step.kind === "password") {
        const r = await authClient.twoFactor.enable({ password: value });
        if (r.error || !r.data || !("totpURI" in r.data))
          throw new Error(r.error?.message ?? "Couldn't start two-step sign-in");
        setStep({ kind: "scan", uri: r.data.totpURI, codes: r.data.backupCodes });
      } else if (step.kind === "scan") {
        const r = await authClient.twoFactor.verifyTotp({ code: value.replace(/\s+/g, "") });
        if (r.error) throw new Error(r.error.message ?? "That code didn't work");
        // A password alone could have opened other sessions; end them now that a code is needed.
        const out = await authClient.revokeOtherSessions();
        if (out.error)
          toast.error("Two-step sign-in is on, but other devices are still signed in. Sign them out below.");
        await resyncPush(); // turning it on gives this device a new session
        qc.invalidateQueries({ queryKey: ["me"] });
        qc.invalidateQueries({ queryKey: ["sessions"] });
        setStep({ kind: "codes", codes: step.codes });
      }
      setValue("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const title =
    step.kind === "password"
      ? "Turn on two-step sign-in"
      : step.kind === "scan"
        ? "Scan with your authenticator app"
        : "Two-step sign-in is on";
  const description =
    step.kind === "password"
      ? "Enter your password to start."
      : step.kind === "scan"
        ? "Use an app like Google Authenticator, 1Password or Authy, then enter the 6-digit code it shows."
        : "Other devices were signed out. Save your backup codes before you close this.";
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={close}
      title={title}
      description={description}
      footer={
        step.kind === "codes" ? (
          <Button onClick={() => close(false)}>I've saved them</Button>
        ) : (
          <>
            <Button variant="outline" onClick={() => close(false)}>
              Cancel
            </Button>
            <Button disabled={!value || busy} onClick={submit}>
              {step.kind === "password" ? "Continue" : "Turn on"}
            </Button>
          </>
        )
      }
    >
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (value && !busy) submit();
        }}
      >
        {step.kind === "password" && (
          <div className="grid gap-1.5">
            <Label htmlFor="tf-pw">Password</Label>
            <Input
              id="tf-pw"
              type="password"
              autoComplete="current-password"
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
          </div>
        )}
        {step.kind === "scan" && (
          <>
            <div className="flex flex-wrap items-center gap-4">
              <QrCode value={step.uri} label="QR code for your authenticator app" />
              <div className="grid min-w-0 flex-1 basis-48 gap-1.5">
                <span className="text-muted-foreground text-xs">Can't scan? Enter this key instead:</span>
                <code className="break-all rounded-md border bg-muted/40 px-2 py-1.5 font-mono text-sm">
                  {grouped(secretOf(step.uri))}
                </code>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="justify-self-start"
                  onClick={() =>
                    navigator.clipboard.writeText(secretOf(step.uri)).then(() => toast.success("Key copied"))
                  }
                >
                  <Copy /> Copy key
                </Button>
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="tf-code">6-digit code</Label>
              <Input
                id="tf-code"
                autoComplete="one-time-code"
                inputMode="numeric"
                maxLength={7}
                className="font-mono tracking-widest"
                value={value}
                onChange={(e) => setValue(e.target.value)}
              />
            </div>
          </>
        )}
        {step.kind === "codes" && <BackupCodes codes={step.codes} />}
        {error && <ErrorNote>{error}</ErrorNote>}
      </form>
    </ResponsiveDialog>
  );
}

/** Asks for the password, runs the action, and can show new backup codes afterwards. */
function PasswordAction({
  open,
  onOpenChange,
  title,
  description,
  action,
  destructive,
  run,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  description: string;
  action: string;
  destructive?: boolean;
  run: (password: string) => Promise<string[] | undefined>;
}) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [codes, setCodes] = useState<string[] | null>(null);
  const close = (o: boolean) => {
    onOpenChange(o);
    if (!o) {
      setPassword("");
      setError(null);
      setCodes(null);
    }
  };
  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const out = await run(password);
      if (out) setCodes(out);
      else close(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={close}
      title={codes ? "Your new backup codes" : title}
      description={codes ? "The old codes no longer work." : description}
      footer={
        codes ? (
          <Button onClick={() => close(false)}>I've saved them</Button>
        ) : (
          <>
            <Button variant="outline" onClick={() => close(false)}>
              Cancel
            </Button>
            <Button variant={destructive ? "destructive" : "default"} disabled={!password || busy} onClick={submit}>
              {action}
            </Button>
          </>
        )
      }
    >
      {codes ? (
        <BackupCodes codes={codes} />
      ) : (
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (password && !busy) submit();
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="pa-pw">Password</Label>
            <Input
              id="pa-pw"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          {error && <ErrorNote>{error}</ErrorNote>}
        </form>
      )}
    </ResponsiveDialog>
  );
}

const noop = () => () => {};
/** False on the server and during hydration, true after: keeps account-dependent markup out of the first render. */
const useHydrated = () =>
  useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );

export function TwoFactorSection() {
  const me = useMe().data;
  const ready = useHydrated() && Boolean(me);
  const qc = useQueryClient();
  const [dialog, setDialog] = useState<"on" | "off" | "codes" | null>(null);
  const on = me?.user.twoFactorEnabled ?? false;
  return (
    <Section title="Two-step sign-in" description="Ask for a code from your phone as well as your password.">
      {!ready ? (
        <Row label="Authenticator app" hint="Checking…" control={<span className="h-8 w-20" />} />
      ) : (
        <Row
          label="Authenticator app"
          hint={
            on
              ? "On. Signing in needs a 6-digit code from your app."
              : "Off. Turn it on so a stolen password alone can't get into your account."
          }
          control={
            on ? (
              <>
                <Badge variant="outline" className="text-[var(--ok)]">
                  On
                </Badge>
                <Button variant="outline" size="sm" onClick={() => setDialog("off")}>
                  Turn off
                </Button>
              </>
            ) : (
              <Button size="sm" onClick={() => setDialog("on")}>
                Turn on
              </Button>
            )
          }
        />
      )}
      {ready && on && (
        <Row
          label="Backup codes"
          hint="For when you don't have your phone. Making new ones replaces the old set."
          control={
            <Button variant="outline" size="sm" onClick={() => setDialog("codes")}>
              Make new codes
            </Button>
          }
        />
      )}
      <TurnOn open={dialog === "on"} onOpenChange={(o) => setDialog(o ? "on" : null)} />
      <PasswordAction
        open={dialog === "off"}
        onOpenChange={(o) => setDialog(o ? "off" : null)}
        title="Turn off two-step sign-in?"
        description="Signing in will only need your password."
        action="Turn off"
        destructive
        run={async (password) => {
          const r = await authClient.twoFactor.disable({ password });
          if (r.error) throw new Error(r.error.message ?? "Couldn't turn it off");
          await resyncPush();
          qc.invalidateQueries({ queryKey: ["me"] });
          qc.invalidateQueries({ queryKey: ["sessions"] });
          toast.success("Two-step sign-in is off");
          return undefined;
        }}
      />
      <PasswordAction
        open={dialog === "codes"}
        onOpenChange={(o) => setDialog(o ? "codes" : null)}
        title="Make new backup codes?"
        description="Enter your password. Your old codes stop working."
        action="Make new codes"
        run={async (password) => {
          const r = await authClient.twoFactor.generateBackupCodes({ password });
          if (r.error || !r.data) throw new Error(r.error?.message ?? "Couldn't make new codes");
          return r.data.backupCodes;
        }}
      />
    </Section>
  );
}
