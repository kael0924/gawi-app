"use client";
import { useId, useState } from "react";
import { ResponsiveDialog } from "@/components/common/responsive-dialog";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { resetTime, useAiStatus } from "@/lib/ai";
import { usePreferences, useSavePreferences } from "@/lib/preferences";
import { Row, Section, SettingsHeader } from "./parts";

export function QuickLogView() {
  const p = usePreferences();
  const save = useSavePreferences();
  const status = useAiStatus().data;
  const id = useId();
  const [asking, setAsking] = useState(false);
  const available = status?.available ?? false;

  return (
    <div className="grid gap-5">
      <SettingsHeader
        title="Quick log"
        description="Short lines like “grab 180” or “tubig 2 baso” are read inside Gawi and never leave it."
      />
      <Section title="Helper for longer sentences">
        <Row
          label="Ask Gemini when Gawi isn't sure"
          htmlFor={id}
          muted={!available}
          hint={
            !status
              ? "Checking…"
              : !available
                ? "Not set up on this server yet."
                : p.aiAssist
                  ? `On. ${status.left} of ${status.limit} lookups left today. The count resets at ${resetTime(status.resetsAt)}.`
                  : "Off. Quick log shows an “Ask Gemini” button only after you turn this on."
          }
          control={
            <Switch
              id={id}
              checked={p.aiAssist}
              disabled={!available && !p.aiAssist}
              onCheckedChange={(on) => (on ? setAsking(true) : save.mutate({ aiAssist: false }))}
            />
          }
        />
        <div className="grid gap-2 bg-muted/50 px-5 py-3 text-muted-foreground text-sm">
          <p>
            When you tap “Ask Gemini”, Gawi sends that one line to Google, with the names of your trackers, accounts and
            spending categories so it can match them. It never sends amounts you saved, your notes or your diary.
          </p>
          <p>Gawi always shows you the result first. Nothing is saved until you tap Save.</p>
        </div>
      </Section>

      <ResponsiveDialog
        open={asking}
        onOpenChange={setAsking}
        title="Turn on the Quick log helper?"
        description="Read this first: it changes where some of your words go."
        footer={
          <>
            <Button variant="outline" onClick={() => setAsking(false)}>
              Keep it off
            </Button>
            <Button
              onClick={() => save.mutate({ aiAssist: true }, { onSuccess: () => setAsking(false) })}
              disabled={save.isPending}
            >
              Turn on
            </Button>
          </>
        }
      >
        <div className="grid gap-3 pb-4 text-sm">
          <p>
            The helper uses Google's free Gemini service. On the free service,{" "}
            <strong className="font-medium">
              Google may keep what you send, use it to improve its products, and people at Google may read it.
            </strong>
          </p>
          <p>Only the lines you choose to send with “Ask Gemini” go to Google. Don't send anything private.</p>
          <p className="text-muted-foreground">You can turn this off here at any time. It stops right away.</p>
        </div>
      </ResponsiveDialog>
    </div>
  );
}
