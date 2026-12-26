"use client";
import type { AiQuickLogInput } from "@gawi/validation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { call, client } from "./client";

const KEY = ["ai", "quick-log"];
const ai = client.api.ai;

/** Whether this person has their own Gemini key connected and still accepted. Never the key itself. */
export const useAiStatus = (enabled = true) =>
  useQuery({ queryKey: KEY, queryFn: () => call(ai["quick-log"].$get()), enabled });

function useRefresh() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ["ai"] });
    qc.invalidateQueries({ queryKey: ["me"] });
  };
}

/** Sends the key once; the server checks it with Google and keeps it encrypted. */
export function useConnectKey() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (key: string) => call(ai.key.$put({ json: { key, accepted: true } })),
    onSuccess: () => {
      refresh();
      toast.success("Gemini key connected");
    },
  });
}

export function useDisconnectKey() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: () => call(ai.key.$delete()),
    onSuccess: () => {
      refresh();
      toast.success("Gemini key removed");
    },
    onError: (e) => toast.error(e.message),
  });
}

/** One lookup with the person's own key. The answer is a draft to review; nothing is saved. */
export function useAskAi() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (json: AiQuickLogInput) => call(ai["quick-log"].$post({ json })),
    onError: refresh, // a key Google stopped accepting shows up in Settings and the button
  });
}
