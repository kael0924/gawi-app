"use client";
import type { AiQuickLogInput } from "@gawi/validation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { call, client } from "./client";

/** Whether the Quick log helper can run here, whether this person turned it on, and lookups left today. */
export const useAiStatus = (enabled = true) =>
  useQuery({ queryKey: ["ai", "quick-log"], queryFn: () => call(client.api.ai["quick-log"].$get()), enabled });

/** One lookup. Only sends the line and the names it needs to match; the answer is a draft to review. */
export function useAskAi() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (json: AiQuickLogInput) => call(client.api.ai["quick-log"].$post({ json })),
    onSettled: () => qc.invalidateQueries({ queryKey: ["ai"] }),
  });
}
