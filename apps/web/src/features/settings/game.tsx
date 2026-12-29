"use client";
import { Lock } from "lucide-react";
import { useId } from "react";
import { Switch } from "@/components/ui/switch";
import { useMe } from "@/lib/api";
import { usePreferences, useSavePreferences } from "@/lib/preferences";
import { Row, Section, SettingsHeader } from "./parts";

export function GameView() {
  const p = usePreferences();
  // Until the account loads, p holds the defaults, not this person's choices: a tap then would save the opposite.
  const loading = !useMe().data;
  const save = useSavePreferences();
  const ids = { xp: useId(), confetti: useId(), motion: useId() };
  return (
    <div className="grid gap-5">
      <SettingsHeader
        title="Game & celebrations"
        description="The game layer is small and optional. Switch off anything you don't want."
      />
      <Section title="Game layer">
        <Row
          label="Show XP and levels"
          htmlFor={ids.xp}
          hint="XP notes, your level, the streak chip in the top bar, and the Progress page."
          control={
            <Switch
              id={ids.xp}
              checked={p.showXp}
              disabled={loading}
              onCheckedChange={(v) => save.mutate({ showXp: v })}
            />
          }
        />
        {!p.showXp && (
          <p className="bg-muted/50 px-5 py-3 text-muted-foreground text-sm">
            XP is off. Gawi hides XP, levels and badges. Your progress is still kept, and turning this back on shows it
            again.
          </p>
        )}
        <Row
          label="Celebrations"
          htmlFor={ids.confetti}
          muted={!p.showXp}
          hint={p.showXp ? "A short confetti burst when you finish a goal or level up." : "Needs XP turned on."}
          control={
            <Switch
              id={ids.confetti}
              checked={p.celebrations && p.showXp}
              disabled={loading || !p.showXp}
              onCheckedChange={(v) => save.mutate({ celebrations: v })}
            />
          }
        />
        <Row
          label="Respect reduced motion"
          htmlFor={ids.motion}
          muted
          hint="Follows your device. Confetti and animations stay off when it asks for less motion."
          control={
            <>
              <span className="flex items-center gap-1 text-muted-foreground text-xs">
                <Lock className="size-3" /> Always on
              </span>
              <Switch id={ids.motion} checked disabled />
            </>
          }
        />
      </Section>
      <p className="text-muted-foreground text-sm">
        Gawi never assigns quests or challenges, so there's nothing to switch off there. Goals are the ones you set.
      </p>
    </div>
  );
}
