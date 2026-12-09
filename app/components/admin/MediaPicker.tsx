import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { api } from "~/lib/api-client";
import { Icon } from "~/components/admin/icons";

export type MediaItem = { id: string; key: string; filename: string; mime: string; size: number; alt: string | null; url: string; created_at: number };

export function useUpload() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (file: File) => {
      const fd = new FormData();
      fd.append("file", file);
      return api<MediaItem>("/api/admin/media", { method: "POST", body: fd });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["media"] }),
  });
}

export function useMedia(q = "") {
  return useQuery({ queryKey: ["media", q], queryFn: () => api<{ items: MediaItem[] }>(`/api/admin/media?q=${encodeURIComponent(q)}`) });
}

/** Hộp chọn ảnh từ thư viện ảnh (có tải lên nhanh) */
export function MediaPicker({ onPick, onClose, accept = "image/" }: { onPick: (m: MediaItem) => void; onClose: () => void; accept?: string }) {
  const [q, setQ] = useState("");
  const { data, isLoading } = useMedia(q);
  const up = useUpload();
  const file = useRef<HTMLInputElement>(null);
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center sm:p-4" onClick={onClose}>
      <div className="card w-full max-w-3xl max-h-[88dvh] flex flex-col p-3.5 sm:p-5 max-sm:!rounded-b-none" style={{ paddingBottom: "max(0.875rem, env(safe-area-inset-bottom))" }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 mb-2">
          <h2 className="mr-auto text-base font-semibold">Chọn ảnh</h2>
          <button className="icon-btn" type="button" aria-label="Đóng" title="Đóng" onClick={onClose}><Icon name="close" size={18} /></button>
        </div>
        <div className="flex gap-2 mb-3 sm:mb-4">
          <input className="input min-w-0 flex-1" type="search" placeholder="Tìm ảnh theo mô tả" aria-label="Tìm ảnh" value={q} onChange={(e) => setQ(e.target.value)} />
          <input ref={file} type="file" hidden accept={`${accept}*`} onChange={async (e) => { const f = e.target.files?.[0]; if (f) onPick(await up.mutateAsync(f)); }} />
          <button className="btn min-h-11 shrink-0" type="button" onClick={() => file.current?.click()} disabled={up.isPending}>{up.isPending ? "Đang tải…" : "Tải ảnh lên"}</button>
        </div>
        {up.error && <p className="text-danger font-bold mb-2">{up.error.message}</p>}
        <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5 sm:gap-3 overflow-y-auto">
          {isLoading && <p className="text-muted col-span-full">Đang tải…</p>}
          {!isLoading && !data?.items.length && <p className="text-muted col-span-full text-center py-6">Chưa có ảnh. Bấm “Tải ảnh lên”.</p>}
          {data?.items.filter((m) => m.mime.startsWith(accept)).map((m) => (
            <button key={m.id} type="button" onClick={() => onPick(m)} className="group text-left min-w-0">
              <img src={m.url} alt={m.alt ?? ""} className="aspect-square w-full object-cover rounded-xl border-2 border-transparent group-hover:border-ink" loading="lazy" />
              <div className="text-xs truncate mt-1 text-muted">{m.alt || "Chưa có mô tả"}</div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
