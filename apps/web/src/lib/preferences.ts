"use client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTheme } from "next-themes";
import { useEffect } from "react";
import { toast } from "sonner";
import { type Me, type Preferences, useMe } from "./api";
import { setCelebrations } from "./celebrate";
import { call, client } from "./client";

export const DEFAULT_PREFERENCES: Preferences = {
  theme: "system",
  showXp: true,
  celebrations: true,
  aiAssist: false,
  hiddenModules: [],
  onboarded: true,
};

/** Modules this person left out of their sidebar (onboarding or Settings). Pages stay reachable by link. */
export const useHiddenModules = (): string[] => useMe().data?.preferences.hiddenModules ?? [];

export const usePreferences = (): Preferences => useMe().data?.preferences ?? DEFAULT_PREFERENCES;

/**
 * XP, levels, streak and badges are shown only when this is on (they keep counting either way).
 * Hidden until the account loads, so people who turned XP off never see it flash.
 */
export const useShowXp = () => useMe().data?.preferences.showXp ?? false;

export function useSavePreferences() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (json: Partial<Pick<Preferences, "theme" | "showXp" | "celebrations" | "aiAssist">>) =>
      call(client.api.me.preferences.$patch({ json })),
    onMutate: async (patch: Partial<Preferences>) => {
      await qc.cancelQueries({ queryKey: ["me"] });
      const prev = qc.getQueryData<Me>(["me"]);
      if (prev) qc.setQueryData<Me>(["me"], { ...prev, preferences: { ...prev.preferences, ...patch } });
      return { prev };
    },
    onError: (e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(["me"], ctx.prev);
      toast.error(e.message);
    },
    onSettled: (_d, _e, patch) => {
      qc.invalidateQueries({ queryKey: ["me"] });
      if ("aiAssist" in patch) qc.invalidateQueries({ queryKey: ["ai"] });
    },
  });
}

/** Theme picks go to the account, so every device follows. */
export function useSetTheme() {
  const { setTheme } = useTheme();
  const save = useSavePreferences();
  return (theme: Preferences["theme"]) => {
    setTheme(theme);
    save.mutate({ theme });
  };
}

/** Keeps this device in step with the account: theme, and whether confetti may fire. */
export function PreferencesSync() {
  const prefs = useMe().data?.preferences;
  const { setTheme } = useTheme();
  // Runs when the account's theme changes (load, or another device); a local pick is saved right away.
  const accountTheme = prefs?.theme;
  useEffect(() => {
    if (accountTheme) setTheme(accountTheme);
  }, [accountTheme, setTheme]);
  const confettiOn = prefs ? prefs.celebrations && prefs.showXp : true;
  useEffect(() => setCelebrations(confettiOn), [confettiOn]);
  return null;
}
