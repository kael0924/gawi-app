"use client";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useQuery } from "@/lib/query";
import { celebrate } from "./celebrate";
import { call, client } from "./client";

export const useProgress = () => useQuery({ queryKey: ["progress"], queryFn: () => call(client.api.progress.$get()) });

type Progress = { totalXp: number; level: number; streak: number };
type MeLike = { preferences?: { showXp: boolean } };

/** After any XP-changing action: refresh the HUD and say what happened. */
export function useXpFeedback() {
  const qc = useQueryClient();
  return (xp: number, progress?: Progress, label?: string) => {
    const before = qc.getQueryData<Progress>(["progress"]);
    qc.invalidateQueries({ queryKey: ["progress"] });
    // XP switched off in Settings: keep counting, say nothing.
    if (qc.getQueryData<MeLike>(["me"])?.preferences?.showXp === false) return;
    if (xp > 0) {
      const levelUp = before && progress && progress.level > before.level;
      if (levelUp) celebrate();
      toast.success(levelUp ? `Level ${progress.level}` : `+${xp} XP`, {
        description: levelUp ? `You reached level ${progress.level}. +${xp} XP` : label,
      });
    }
  };
}
