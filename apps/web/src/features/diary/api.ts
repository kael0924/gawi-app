"use client";
import type { DiaryEntryInput } from "@gawi/validation";
import { keepPreviousData, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { call, client, type InferResponseType } from "@/lib/client";
import { useXpFeedback } from "@/lib/progress";
import { useQuery } from "@/lib/query";

const d = client.api.w[":workspaceId"].diary;
export type DiaryDay = InferResponseType<(typeof d)[":date"]["$get"], 200>;
export type DiaryMonth = InferResponseType<typeof d.$get, 200>;

export const useDiaryDay = (ws: string | undefined, date: string) =>
  useQuery({
    queryKey: ["diary-day", ws, date],
    queryFn: () => call(d[":date"].$get({ param: { workspaceId: ws!, date } })),
    enabled: !!ws && !!date,
    // The editor owns the text while it's open.
    refetchOnWindowFocus: false,
  });

export const useDiaryMonth = (ws: string | undefined, month: string) =>
  useQuery({
    queryKey: ["diary-month", ws, month],
    queryFn: () => call(d.$get({ param: { workspaceId: ws! }, query: { month } })),
    enabled: !!ws && !!month,
    placeholderData: keepPreviousData,
  });

export const useDiarySearch = (ws: string | undefined, q: string) =>
  useQuery({
    queryKey: ["diary-search", ws, q],
    queryFn: () => call(d.search.$get({ param: { workspaceId: ws! }, query: { q } })),
    enabled: !!ws && q.trim().length > 0,
    placeholderData: keepPreviousData,
  });

export const useOnThisDay = (ws: string | undefined, date: string) =>
  useQuery({
    queryKey: ["diary-otd", ws, date],
    queryFn: () => call(d["on-this-day"].$get({ param: { workspaceId: ws! }, query: { date } })),
    enabled: !!ws && !!date,
    staleTime: 5 * 60_000,
  });

export function useSaveDay(ws: string, date: string) {
  const qc = useQueryClient();
  const xp = useXpFeedback();
  return useMutation({
    mutationFn: (json: DiaryEntryInput) => call(d[":date"].$put({ param: { workspaceId: ws, date }, json })),
    onSuccess: (r) => {
      qc.setQueryData<DiaryDay>(["diary-day", ws, date], (old) =>
        old ? { ...old, entry: r.entry ? { ...r.entry, content: old.entry?.content ?? r.entry.content } : null } : old,
      );
      qc.invalidateQueries({ queryKey: ["diary-month", ws] });
      qc.invalidateQueries({ queryKey: ["diary-search", ws] });
      if (r.xp !== 0) xp(r.xp, r.progress ?? undefined, r.xp > 0 ? "Diary entry for today" : "Today's entry removed");
    },
    onError: (e) => toast.error(`Couldn't save: ${e.message}`),
  });
}
