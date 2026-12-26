"use client";
import type { AttachTarget } from "@gawi/validation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { call, client, type InferResponseType } from "@/lib/client";
import { useQuery } from "@/lib/query";

const f = client.api.w[":workspaceId"].files;
export type StoredFile = InferResponseType<typeof f.$get, 200>[number];

const key = (ws: string, target: AttachTarget, id: string) => ["files", ws, target, id] as const;

export const useAttachments = (ws: string, target: AttachTarget, id: string) =>
  useQuery({
    queryKey: key(ws, target, id),
    queryFn: () => call(f.$get({ param: { workspaceId: ws }, query: { target, id } })),
  });

/**
 * Sends one file as a form upload, reporting progress (fetch can't). Resolves with the stored file, rejects with
 * the server's message.
 */
export function sendFile<T>(url: string, file: File, onProgress?: (fraction: number) => void) {
  return new Promise<T>((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open("POST", url);
    x.withCredentials = true;
    x.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    x.onload = () => {
      let body: { error?: string; message?: string } & T;
      try {
        body = JSON.parse(x.responseText);
      } catch {
        return reject(new Error(x.status === 413 ? "That file is over 4 MB" : "Upload failed"));
      }
      if (x.status >= 200 && x.status < 300) resolve(body);
      else reject(new Error(body.error ?? body.message ?? "Upload failed"));
    };
    x.onerror = () => reject(new Error("Upload failed. Check your connection and try again."));
    const fd = new FormData();
    fd.append("file", file);
    x.send(fd);
  });
}

export const attachUrl = (ws: string, target: AttachTarget, id: string) =>
  `/api/w/${ws}/files?target=${target}&id=${encodeURIComponent(id)}`;

export function useAddAttachment(ws: string, target: AttachTarget, id: string) {
  const qc = useQueryClient();
  return (file: File, onProgress?: (n: number) => void) =>
    sendFile<StoredFile>(attachUrl(ws, target, id), file, onProgress).then((row) => {
      qc.setQueryData<StoredFile[]>(key(ws, target, id), (old) => [...(old ?? []), row]);
      return row;
    });
}

export function useRemoveAttachment(ws: string, target: AttachTarget, id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (fileId: string) => call(f[":id"].$delete({ param: { workspaceId: ws, id: fileId } })),
    onMutate: async (fileId) => {
      const prev = qc.getQueryData<StoredFile[]>(key(ws, target, id));
      qc.setQueryData<StoredFile[]>(key(ws, target, id), (old) => old?.filter((x) => x.id !== fileId));
      return { prev };
    },
    onError: (e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(key(ws, target, id), ctx.prev);
      toast.error(e.message);
    },
  });
}

/** DELETE a profile or workspace picture; resolves when it's gone. */
export async function removePicture(url: string) {
  const r = await fetch(url, { method: "DELETE", credentials: "include" });
  if (!r.ok) {
    const body = (await r.json().catch(() => ({}))) as { error?: string; message?: string };
    throw new Error(body.error ?? body.message ?? "Couldn't remove the picture");
  }
}
