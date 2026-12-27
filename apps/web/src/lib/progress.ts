"use client";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useQuery } from "@/lib/query";
import { celebrate } from "./celebrate";
import { call, client } from "./client";
import { announceLevelUp } from "./level-up";

export const useProgress = () => useQuery({ queryKey: ["progress"], queryFn: () => call(client.api.progress.$get()) });

type Progress = { totalXp: number; level: number; streak: number; into?: number; next?: number };
type MeLike = { preferences?: { showXp: boolean } };

/** After any XP-changing action: refresh the HUD and say what happened. */
/** A button on the saved message, such as View. */
export type ToastAction = { label: string; onClick: () => void };

export function useXpFeedback() {
  const qc = useQueryClient();
  /** Returns whether it said anything, so callers can show their own message instead. */
  return (xp: number, progress?: Progress, label?: string, action?: ToastAction): boolean => {
    const before = qc.getQueryData<Progress>(["progress"]);
    qc.invalidateQueries({ queryKey: ["progress"] });
    // XP switched off in Settings: keep counting, say nothing.
    if (qc.getQueryData<MeLike>(["me"])?.preferences?.showXp === false) return false;
    if (xp > 0) {
      const levelUp = before && progress && progress.level > before.level;
      if (levelUp) {
        celebrate();
        announceLevelUp({
          level: progress.level,
          totalXp: progress.totalXp,
          next: (progress.next ?? 0) - (progress.into ?? 0),
        });
      } else toast.success(`+${xp} XP`, { description: label, action });
      return true;
    }
    return false;
  };
}
