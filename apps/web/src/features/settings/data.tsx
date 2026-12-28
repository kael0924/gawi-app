"use client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Download } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { PasswordInput } from "@/components/common/password-input";
import { ResponsiveDialog } from "@/components/common/responsive-dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { PixelLock } from "@/features/notes/locked/pixel-lock";
import { api, useMe } from "@/lib/api";
import { signOutAndLeave } from "@/lib/sign-out";
import { Row, Section, SettingsHeader } from "./parts";

async function download() {
  const res = await fetch("/api/me/export", { credentials: "same-origin" });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? "Couldn't make your export");
  }
  const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "gawi-export.json";
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function DeleteAccount() {
  const me = useMe().data;
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const shared = me?.workspaces.filter((w) => w.kind !== "personal") ?? [];
  const del = useMutation({
    mutationFn: () =>
      api("/me/delete", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password }),
      }),
    onSuccess: async () => {
      qc.clear();
      await signOutAndLeave();
    },
    onError: (e) => setError(e.message),
  });
  return (
    <>
      <Row
        label="Delete account"
        hint="Removes your account and your personal workspace for good. This can't be undone."
        control={
          <Button variant="destructive" size="sm" onClick={() => setOpen(true)}>
            Delete account
          </Button>
        }
      />
      <ResponsiveDialog
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o) {
            setPassword("");
            setError(null);
          }
        }}
        title="Delete your account?"
        description="Everything in Personal goes: trackers, food, diary, notes, money, tasks, goals and progress."
        footer={
          <>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Keep my account
            </Button>
            <Button variant="destructive" disabled={!password || del.isPending} onClick={() => del.mutate()}>
              Delete for good
            </Button>
          </>
        }
      >
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (password && !del.isPending) del.mutate();
          }}
        >
          {shared.length > 0 && (
            <p className="text-muted-foreground text-sm">
              In {shared.map((w) => w.name).join(", ")}, what you added stays for the others and passes to the owner. If
              you own a shared workspace with other people, hand it over first.
            </p>
          )}
          <p className="text-muted-foreground text-sm">Want a copy first? Download your data before you go.</p>
          <div className="grid gap-1.5">
            <Label htmlFor="del-pw">Enter your password to confirm</Label>
            <PasswordInput
              id="del-pw"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          {error && (
            <p role="alert" className="rounded-md bg-danger-bg px-3 py-2 text-destructive text-sm">
              {error}
            </p>
          )}
        </form>
      </ResponsiveDialog>
    </>
  );
}

export function DataSettingsView() {
  const exp = useMutation({ mutationFn: download, onError: (e) => toast.error(e.message) });
  return (
    <div className="grid gap-5">
      <SettingsHeader title="Data & account" description="Your data is yours. Take a copy any time." />
      <Section title="Your data">
        <Row
          label="Download your data"
          hint="A JSON file with everything in Personal, what you added in shared workspaces, and your settings. Passwords and sign-in details are never included."
          control={
            <Button variant="outline" size="sm" onClick={() => exp.mutate()} disabled={exp.isPending}>
              <Download /> {exp.isPending ? "Preparing…" : "Download"}
            </Button>
          }
        />
        <div className="flex items-start gap-2.5 px-5 py-3.5 text-muted-foreground text-sm">
          <PixelLock className="mt-1.5" />
          <p>Locked notes stay encrypted in the download. You need your passphrase or recovery phrase to read them.</p>
        </div>
      </Section>
      <p className="text-muted-foreground text-sm">
        How Gawi handles your data:{" "}
        <Link href="/privacy" className="text-foreground underline underline-offset-4">
          Privacy Notice
        </Link>{" "}
        and{" "}
        <Link href="/terms" className="text-foreground underline underline-offset-4">
          Terms of Use
        </Link>
        .
      </p>
      <Section title="Danger zone">
        <DeleteAccount />
      </Section>
    </div>
  );
}
