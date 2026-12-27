"use client";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { SettingsCard } from "@/components/common/skeletons";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Row, Section, SettingsHeader } from "@/features/settings/parts";
import { useMe } from "@/lib/api";
import { call, client } from "@/lib/client";
import {
  currentSubscription,
  desktopRefresh,
  disablePush,
  enablePush,
  inDesktopApp,
  type PushState,
  pushState,
} from "@/lib/push";
import { type NotificationSettings, useNotificationSettings, usePushInfo, useSaveNotificationSettings } from "./api";
import { time12 } from "./reminders";

const FROM = ["20:00", "21:00", "22:00", "23:00"];
const TO = ["05:00", "06:00", "07:00", "08:00", "09:00"];

const STATE_TEXT: Record<PushState, string> = {
  unsupported: "This browser can't receive push notifications. Reminders still show in the bell.",
  "ios-install":
    "On iPhone and iPad, add Gawi to your Home Screen first (Share, then Add to Home Screen), then turn this on there.",
  denied: "Blocked for this site. Allow notifications in your browser's site settings, then come back.",
  off: "Off. Nothing is sent to this browser.",
  on: "On for this browser.",
  desktop: "The Gawi app shows reminders as Mac notifications while it's running, even with its window closed.",
};

function PushCard() {
  const info = usePushInfo();
  const qc = useQueryClient();
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [mine, setMine] = useState<string | null>(null);
  const id = useId();
  // Compare this browser's subscription with what the server holds for this account.
  const known = info.data?.browsers.map((b) => b.endpoint).join("\n");
  useEffect(() => {
    if (known === undefined) return;
    pushState(known ? known.split("\n") : []).then(setState);
    currentSubscription().then((s) => setMine(s?.endpoint ?? null));
  }, [known]);
  const refresh = async () => {
    const fresh = await qc.fetchQuery({
      queryKey: ["notifications", "push"],
      queryFn: () => call(client.api.notifications.push.$get()),
    });
    setState(await pushState(fresh.browsers.map((b) => b.endpoint)));
    setMine((await currentSubscription())?.endpoint ?? null);
  };
  const serverReady = !!info.data?.publicKey;
  const canToggle = serverReady && (state === "on" || state === "off");

  const toggle = async (on: boolean) => {
    setBusy(true);
    try {
      if (on) await enablePush(info.data!.publicKey!);
      else await disablePush();
      toast.success(on ? "Push notifications on" : "Push notifications off");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't change push notifications");
    } finally {
      await refresh();
      setBusy(false);
    }
  };
  const test = async () => {
    try {
      const r = await call(client.api.notifications.push.test.$post());
      qc.invalidateQueries({ queryKey: ["notifications"] });
      if (inDesktopApp()) {
        desktopRefresh();
        toast.success("Test sent. It shows as a Mac notification in a moment.");
      } else if (r.pushed) toast.success("Test sent. It should appear in a moment.");
      else if (r.browsers > 0) toast.warning("Couldn't reach your browser's push service. The test is in the bell.");
      else toast.success("Test added to the bell. Turn on push to get it as a notification too.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't send a test");
    }
  };
  const others = (info.data?.browsers ?? []).filter((b) => b.endpoint !== mine);

  return (
    <Section title={state === "desktop" ? "This app" : "Web push"}>
      <Row
        label={state === "desktop" ? "Mac notifications" : "Push notifications on this browser"}
        htmlFor={id}
        hint={
          state === null || info.isPending
            ? "Checking this browser…"
            : !serverReady
              ? "Push isn't set up on this server yet. Reminders still show in the bell."
              : STATE_TEXT[state]
        }
        control={
          <>
            <Button size="sm" variant="outline" onClick={test}>
              Send a test
            </Button>
            {state !== "desktop" && (
              <Switch id={id} checked={state === "on"} disabled={!canToggle || busy} onCheckedChange={toggle} />
            )}
          </>
        }
      />
      {others.length > 0 && (
        <div className="px-5 py-3.5">
          <p className="mb-2 font-medium text-sm">Other browsers</p>
          <ul className="grid gap-2">
            {others.map((b) => (
              <li key={b.id} className="flex items-center justify-between gap-3 text-sm">
                <span>
                  {b.label || "Browser"}
                  <span className="text-muted-foreground">
                    {" "}
                    · added {new Date(b.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                  </span>
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={async () => {
                    await call(client.api.notifications.push.unsubscribe.$post({ json: { endpoint: b.endpoint } }));
                    qc.invalidateQueries({ queryKey: ["notifications", "push"] });
                    toast.success(`Push off for ${b.label || "that browser"}`);
                  }}
                >
                  Turn off
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Section>
  );
}

export function NotificationSettingsView() {
  const settings = useNotificationSettings();
  const save = useSaveNotificationSettings();
  const me = useMe();
  const ids = { reminders: useId(), bills: useId(), events: useId(), digest: useId(), quiet: useId() };
  const s = settings.data;
  const set = (patch: Partial<NotificationSettings>) => s && save.mutate({ ...s, ...patch });
  const tz = me.data?.user.timezone ?? "your time zone";

  return (
    <div className="grid gap-5">
      <SettingsHeader
        title="Notifications"
        description="Gawi only sends what you turn on here, and never anything you did not ask for."
      />
      <PushCard />
      {!s ? (
        <>
          <SettingsCard rows={3} />
          <SettingsCard rows={1} />
        </>
      ) : (
        <>
          <Section title="What to send" description="These apply to the bell and to push.">
            <Row
              label="Reminders"
              htmlFor={ids.reminders}
              hint="Reminders you set on tasks and trackers, such as water at 3:00 PM."
              control={
                <Switch id={ids.reminders} checked={s.reminders} onCheckedChange={(v) => set({ reminders: v })} />
              }
            />
            <Row
              label="Bills due"
              htmlFor={ids.bills}
              hint="3 days before and on the due day, at 9:00 AM."
              control={<Switch id={ids.bills} checked={s.bills} onCheckedChange={(v) => set({ bills: v })} />}
            />
            <Row
              label="Calendar events"
              htmlFor={ids.events}
              hint="30 minutes before an event starts. All-day events at 9:00 AM."
              control={<Switch id={ids.events} checked={s.events} onCheckedChange={(v) => set({ events: v })} />}
            />
          </Section>
          <Section title="Email" description="Tasks and trackers stay in the bell and push, so your inbox stays quiet.">
            <Row
              label="Morning summary"
              htmlFor={ids.digest}
              hint="One email around 7:00 AM with the day's events and bills. Only on days that have any, and only once your email is confirmed."
              control={
                <Switch id={ids.digest} checked={s.emailDigest} onCheckedChange={(v) => set({ emailDigest: v })} />
              }
            />
          </Section>
          <Section title="Quiet hours" description="Push notifications wait until quiet hours end. Nothing is lost.">
            <Row
              label="Pause overnight"
              htmlFor={ids.quiet}
              hint={`Between ${time12(s.quietFrom)} and ${time12(s.quietTo)} (${tz}).`}
              control={
                <Switch id={ids.quiet} checked={s.quietEnabled} onCheckedChange={(v) => set({ quietEnabled: v })} />
              }
            />
            {s.quietEnabled && (
              <div className="flex flex-wrap items-center gap-2 px-5 py-3.5 text-sm">
                Quiet from
                <Select value={s.quietFrom} onValueChange={(v) => set({ quietFrom: v })}>
                  <SelectTrigger size="sm" className="w-28" aria-label="Quiet hours start">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[...new Set([...FROM, s.quietFrom])].sort().map((t) => (
                      <SelectItem key={t} value={t}>
                        {time12(t)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                to
                <Select value={s.quietTo} onValueChange={(v) => set({ quietTo: v })}>
                  <SelectTrigger size="sm" className="w-28" aria-label="Quiet hours end">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[...new Set([...TO, s.quietTo])].sort().map((t) => (
                      <SelectItem key={t} value={t}>
                        {time12(t)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </Section>
        </>
      )}
    </div>
  );
}
