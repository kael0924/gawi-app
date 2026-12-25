"use client";
import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { usePreferences, useSetTheme } from "@/lib/preferences";
import { Row, Section, SettingsHeader } from "./parts";

export function AppearanceView() {
  const { theme } = usePreferences();
  const { resolvedTheme } = useTheme();
  const setTheme = useSetTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return (
    <div className="grid gap-5">
      <SettingsHeader
        title="Appearance"
        description="Make Gawi look the way you like. This follows you to every device."
      />
      <Section title="Theme">
        <Row
          label="Colour mode"
          hint={
            theme === "system"
              ? `Following your device${mounted && resolvedTheme ? `: ${resolvedTheme} right now` : ""}.`
              : "Light and dark are equally supported."
          }
          control={
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              value={theme}
              onValueChange={(v) => v && setTheme(v as typeof theme)}
              aria-label="Colour mode"
            >
              <ToggleGroupItem value="light" className="px-3">
                <Sun /> Light
              </ToggleGroupItem>
              <ToggleGroupItem value="dark" className="px-3">
                <Moon /> Dark
              </ToggleGroupItem>
              <ToggleGroupItem value="system" className="px-3">
                <Monitor /> System
              </ToggleGroupItem>
            </ToggleGroup>
          }
        />
      </Section>
    </div>
  );
}
