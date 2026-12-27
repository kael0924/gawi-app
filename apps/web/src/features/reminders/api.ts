"use client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { call, client, type InferRequestType, type InferResponseType } from "@/lib/client";
import { desktopRefresh } from "@/lib/push";
import { useQuery } from "@/lib/query";

const w = client.api.w[":workspaceId"];
const n = client.api.notifications;
export type Reminder = InferResponseType<typeof w.reminders.$get, 200>[number];
export type ReminderInput = InferRequestType<typeof w.reminders.$post>["json"];
export type Inbox = InferResponseType<typeof n.$get, 200>;
export type NotificationSettings = InferResponseType<typeof n.settings.$get, 200>;
export type PushInfo = InferResponseType<typeof n.push.$get, 200>;

export const useReminders = (ws: string | undefined, kind: "task" | "tracker", targetId: string) =>
  useQuery({
    queryKey: ["reminders", ws, kind, targetId],
    queryFn: () => call(w.reminders.$get({ param: { workspaceId: ws! }, query: { kind, targetId } })),
    enabled: !!ws,
  });

export function useAddReminder(ws: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (json: ReminderInput) => call(w.reminders.$post({ param: { workspaceId: ws }, json })),
    onSuccess: (_r, v) => {
      desktopRefresh();
      return qc.invalidateQueries({ queryKey: ["reminders", ws, v.kind, v.targetId] });
    },
    onError: (e) => toast.error(e.message),
  });
}

export function useRemoveReminder(ws: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => call(w.reminders[":id"].$delete({ param: { workspaceId: ws, id } })),
    onSuccess: () => {
      desktopRefresh();
      return qc.invalidateQueries({ queryKey: ["reminders", ws] });
    },
    onError: (e) => toast.error(e.message),
  });
}

/** The bell. Polls once a minute (and on focus) so new reminders show without a reload. */
export const useInbox = () =>
  useQuery({
    queryKey: ["notifications"],
    queryFn: () => call(n.$get()),
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });

export function useMarkRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids?: string[]) => call(n.read.$post({ json: { ids } })),
    onMutate: async (ids) => {
      await qc.cancelQueries({ queryKey: ["notifications"] });
      qc.setQueryData<Inbox>(["notifications"], (old) => {
        if (!old) return old;
        const now = new Date().toISOString();
        const items = old.items.map((i) => (!i.readAt && (!ids || ids.includes(i.id)) ? { ...i, readAt: now } : i));
        return { items, unread: items.filter((i) => !i.readAt).length };
      });
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ["notifications"] }),
  });
}

export const useNotificationSettings = () =>
  useQuery({ queryKey: ["notifications", "settings"], queryFn: () => call(n.settings.$get()) });

export function useSaveNotificationSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (json: NotificationSettings) => call(n.settings.$put({ json })),
    onMutate: async (json) => {
      await qc.cancelQueries({ queryKey: ["notifications", "settings"] });
      const prev = qc.getQueryData<NotificationSettings>(["notifications", "settings"]);
      qc.setQueryData(["notifications", "settings"], json);
      return { prev };
    },
    onError: (e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(["notifications", "settings"], ctx.prev);
      toast.error(e.message);
    },
    onSuccess: (data) => {
      desktopRefresh();
      qc.setQueryData(["notifications", "settings"], data);
    },
  });
}

export const usePushInfo = () => useQuery({ queryKey: ["notifications", "push"], queryFn: () => call(n.push.$get()) });
