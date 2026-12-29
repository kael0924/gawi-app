"use client";
import type { DiaryEntryInput } from "@gawi/validation";
import { keepPreviousData, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useNoteLock } from "@/features/notes/locked/lock-store";
import { fetchVault, VAULT_KEY } from "@/features/notes/locked/vault-api";
import { useMe } from "@/lib/api";
import { call, client, type InferResponseType } from "@/lib/client";
import { useXpFeedback } from "@/lib/progress";
import { useQuery } from "@/lib/query";

const d = client.api.w[":workspaceId"].diary;
export type DiaryDay = InferResponseType<(typeof d)[":date"]["$get"], 200>;
export type DiaryMonth = InferResponseType<typeof d.$get, 200>;

/**
 * "Lock Diary too": Diary's pages hide entries until locked notes are unlocked (a screen lock; entries stay normal
 * on the server). `ready` is false while the account (and, with the lock on, the vault) is still loading: callers
 * treat that as locked, so nothing is fetched or shown before the answer is known. With no vault the switch is
 * ignored (Reset turns it off on the server too). `on`: the lock applies here, open or not.
 */
export function useDiaryLocked(): { locked: boolean; ready: boolean; on: boolean } {
  const me = useMe();
  const { unlocked } = useNoteLock();
  const wanted = me.data?.preferences.diaryLock === true;
  // Asked for only with the switch on: without a vault the API answers 404, which is noise everywhere else.
  const vault = useQuery({ queryKey: VAULT_KEY, queryFn: fetchVault, enabled: wanted });
  if (!me.data) return { locked: true, ready: false, on: false };
  if (!wanted) return { locked: false, ready: true, on: false };
  if (vault.isPending) return { locked: true, ready: false, on: true };
  // A vault that couldn't be read keeps Diary locked; the unlock card shows that error when tried.
  const on = vault.data !== null;
  return { locked: on && !unlocked, ready: true, on };
}

/** Day, month, search and On this day: only once Diary is known to be open. */
const useDiaryOpen = () => {
  const { locked, ready } = useDiaryLocked();
  return ready && !locked;
};

export const useDiaryDay = (ws: string | undefined, date: string) =>
  useQuery({
    queryKey: ["diary-day", ws, date],
    queryFn: () => call(d[":date"].$get({ param: { workspaceId: ws!, date } })),
    enabled: useDiaryOpen() && !!ws && !!date,
    // The editor owns the text while it's open.
    refetchOnWindowFocus: false,
  });

export const useDiaryMonth = (ws: string | undefined, month: string) =>
  useQuery({
    queryKey: ["diary-month", ws, month],
    queryFn: () => call(d.$get({ param: { workspaceId: ws! }, query: { month } })),
    enabled: useDiaryOpen() && !!ws && !!month,
    placeholderData: keepPreviousData,
  });

export const useDiarySearch = (ws: string | undefined, q: string) =>
  useQuery({
    queryKey: ["diary-search", ws, q],
    queryFn: () => call(d.search.$get({ param: { workspaceId: ws! }, query: { q } })),
    enabled: useDiaryOpen() && !!ws && q.trim().length > 0,
    placeholderData: keepPreviousData,
  });

/** Diary's "On this day" side panel: past entries' text, so it follows the Diary lock like the rest of Diary. */
export const useOnThisDay = (ws: string | undefined, date: string) =>
  useQuery({
    queryKey: ["diary-otd", ws, date],
    queryFn: () => call(d["on-this-day"].$get({ param: { workspaceId: ws! }, query: { date } })),
    enabled: useDiaryOpen() && !!ws && !!date,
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
