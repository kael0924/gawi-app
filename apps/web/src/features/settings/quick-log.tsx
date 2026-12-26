"use client";
import { ExternalLink } from "lucide-react";
import { useId, useState } from "react";
import { ResponsiveDialog } from "@/components/common/responsive-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAiStatus, useConnectKey, useDisconnectKey } from "@/lib/ai";
import { shortDate } from "@/lib/format";
import { Section, SettingsHeader } from "./parts";

const STUDIO = "https://aistudio.google.com/apikey";

export function QuickLogView() {
  const q = useAiStatus();
  const s = q.data;
  const connect = useConnectKey();
  const disconnect = useDisconnectKey();
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState("");
  const id = useId();
  const close = () => {
    setOpen(false);
    setKey("");
    connect.reset();
  };

  const footer = !s?.available ? undefined : s.connected ? (
    <>
      <Button variant="ghost" onClick={() => disconnect.mutate()} disabled={disconnect.isPending}>
        Disconnect
      </Button>
      <Button variant="outline" onClick={() => setOpen(true)}>
        Replace key
      </Button>
    </>
  ) : (
    <Button onClick={() => setOpen(true)}>Connect your key</Button>
  );

  return (
    <div className="grid gap-5">
      <SettingsHeader
        title="Quick log"
        description="Short lines like “grab 180” or “tubig 2 baso” are read inside Gawi and never leave it."
      />
      <Section
        title="Gemini helper"
        description="For longer sentences Gawi can't read on its own, using your own free Gemini key."
        footer={footer}
      >
        <div className="grid gap-2 px-5 py-4 text-sm">
          {!s ? (
            <p className="text-muted-foreground">Checking…</p>
          ) : !s.available ? (
            <p className="text-muted-foreground">Not set up on this server yet.</p>
          ) : !s.connected ? (
            <ol className="grid list-decimal gap-1.5 pl-5">
              <li>
                Open{" "}
                <a
                  className="inline-flex items-center gap-1 underline underline-offset-4"
                  href={STUDIO}
                  target="_blank"
                  rel="noreferrer"
                >
                  Google AI Studio <ExternalLink className="size-3" />
                </a>{" "}
                and sign in with your Google account.
              </li>
              <li>Choose “Create API key”, then copy it.</li>
              <li>Come back here, tap “Connect your key” and paste it.</li>
            </ol>
          ) : s.status === "invalid" ? (
            <p className="text-destructive">
              Google no longer accepts your key <span className="font-mono">{s.masked}</span>. Create a new one in AI
              Studio and replace it.
            </p>
          ) : (
            <>
              <p className="font-medium">
                Connected: <span className="font-mono tracking-tight">{s.masked}</span>
              </p>
              <p className="text-muted-foreground">
                Checked with Google {s.verifiedAt ? shortDate(String(s.verifiedAt).slice(0, 10)) : ""}. Quick log shows
                “Ask Gemini” when it isn't sure what you meant.
              </p>
            </>
          )}
        </div>
        <div className="grid gap-2 bg-muted/50 px-5 py-3 text-muted-foreground text-sm">
          <p>
            When you tap “Ask Gemini”, Gawi sends that one line to Google with your key, plus the names of your
            trackers, accounts and spending categories so it can match them. Never your saved entries, notes or diary.
          </p>
          <p>
            Your key is stored encrypted and is never shown again, not even to you. Its free limits are your Google
            account's. Nothing is saved until you check the result and tap Save.
          </p>
        </div>
      </Section>

      <ResponsiveDialog
        open={open}
        onOpenChange={(o) => (o ? setOpen(true) : close())}
        title={s?.connected ? "Replace your Gemini key" : "Connect your Gemini key"}
        description="Read this first: it changes where some of your words go."
        footer={
          <>
            <Button variant="outline" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" form={`${id}-form`} disabled={connect.isPending || key.trim().length < 30}>
              {connect.isPending ? "Checking with Google…" : "Check and connect"}
            </Button>
          </>
        }
      >
        <form
          id={`${id}-form`}
          className="grid gap-4 pb-4 text-sm"
          onSubmit={(e) => {
            e.preventDefault();
            connect.mutate(key.trim(), { onSuccess: close });
          }}
        >
          <p>
            Gemini's free tier is Google's service under your Google account.{" "}
            <strong className="font-medium">
              On the free tier, Google may keep what you send, use it to improve its products, and people at Google may
              read it.
            </strong>{" "}
            Only lines you send with “Ask Gemini” go to Google. Don't send anything private.
          </p>
          <div className="grid gap-2">
            <Label htmlFor={`${id}-key`}>API key</Label>
            <Input
              id={`${id}-key`}
              type="password"
              autoComplete="off"
              spellCheck={false}
              placeholder={s?.masked ?? "AIza••••••••••••••••"}
              value={key}
              onChange={(e) => setKey(e.target.value)}
              aria-invalid={connect.isError || undefined}
            />
            {connect.isError ? (
              <p className="text-destructive text-sm">{connect.error.message}</p>
            ) : (
              <p className="text-muted-foreground text-xs">
                {s?.masked
                  ? `Your current key is ${s.masked}. Paste a new one to replace it.`
                  : "Copy the whole key from AI Studio. Gawi checks it with Google, then keeps it encrypted."}
              </p>
            )}
          </div>
        </form>
      </ResponsiveDialog>
    </div>
  );
}
