import { useQueryClient, useMutation } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { api } from "~/lib/api-client";
import type { Route } from "./+types/media";
import { requirePerm } from "~/lib/auth.server";
import { PageHead } from "~/components/admin/ui";
import { useMedia, useUpload, type MediaItem } from "~/components/admin/MediaPicker";
import { actions, useAppDispatch } from "~/store";
import { Icon } from "~/components/admin/icons";
import { Sheet } from "~/components/ui";

export function loader({ context }: Route.LoaderArgs) { requirePerm(context, "media.write"); return null; }
export const meta = () => [{ title: "Thư viện ảnh — CMS" }];

function Detail({ m, onClose }: { m: MediaItem; onClose: () => void }) {
  const qc = useQueryClient();
  const dispatch = useAppDispatch();
  const [text, setText] = useState(m.alt ?? "");
  const [sure, setSure] = useState(false);
  const isImg = m.mime.startsWith("image/");
  const abs = (u: string) => (u.startsWith("http") ? u : location.origin + u);
  const save = useMutation({
    mutationFn: (v: { alt?: string; ai?: boolean }) => api<{ alt: string | null; renamed: boolean; key: string }>(`/api/admin/media`, { method: "PATCH", json: { id: m.id, ...v } }),
    onSuccess: (r, v) => {
      qc.invalidateQueries({ queryKey: ["media"] });
      if (v.ai) setText(r.alt ?? "");
      dispatch(actions.toast("ok", v.ai ? `Đã viết mô tả: “${r.alt}”` : "Đã lưu mô tả ảnh"));
    },
    onError: (e) => dispatch(actions.toast("error", (e as Error).message)),
  });
  const del = useMutation({
    mutationFn: () => api(`/api/admin/media?id=${m.id}`, { method: "DELETE" }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["media"] }); dispatch(actions.toast("ok", "Đã xoá ảnh")); onClose(); },
    onError: (e) => dispatch(actions.toast("error", (e as Error).message)),
  });
  return (
    <div className="grid gap-3 p-3.5 sm:p-5">
      {isImg ? <img src={m.url} alt={m.alt ?? ""} className="w-full max-h-[40dvh] object-contain rounded-xl bg-bg" /> : <div className="h-32 grid place-items-center bg-bg rounded-xl font-bold">{m.mime.split("/")[1]}</div>}
      {isImg && (
        <>
          <label className="field">Mô tả ảnh
            <textarea className="input" rows={2} maxLength={200} value={text} onChange={(e) => setText(e.target.value)} placeholder="Ví dụ: Quầy cà phê buổi sáng" />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button className="btn btn-primary min-h-11" disabled={save.isPending || text === (m.alt ?? "")} onClick={() => save.mutate({ alt: text })}>Lưu mô tả</button>
            <button className="btn min-h-11" disabled={save.isPending} onClick={() => save.mutate({ ai: true })}><Icon name="ai" size={16} /> {save.isPending ? "Đang viết…" : "AI viết mô tả"}</button>
          </div>
        </>
      )}
      <button className="btn min-h-11" onClick={() => { navigator.clipboard.writeText(abs(m.url)); dispatch(actions.toast("info", "Đã chép link ảnh")); }}><Icon name="link" size={16} /> Chép link ảnh</button>
      {sure ? (
        <>
          <p className="text-sm text-muted text-center">Xoá rồi không lấy lại được. Chắc chắn xoá ảnh này?</p>
          <div className="grid grid-cols-2 gap-2">
            <button className="btn min-h-11" onClick={() => setSure(false)}>Không xoá</button>
            <button className="btn btn-danger min-h-11" disabled={del.isPending} onClick={() => del.mutate()}>Xoá hẳn</button>
          </div>
        </>
      ) : (
        <button className="btn btn-ghost text-danger min-h-11" onClick={() => setSure(true)}><Icon name="trash" size={16} /> Xoá ảnh</button>
      )}
    </div>
  );
}

export default function Media() {
  const [q, setQ] = useState("");
  const { data, isLoading } = useMedia(q);
  const up = useUpload();
  const dispatch = useAppDispatch();
  const input = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const current = data?.items.find((m) => m.id === sel) ?? null;
  const uploadAll = async (files: FileList | File[]) => {
    for (const f of Array.from(files)) {
      try { await up.mutateAsync(f); dispatch(actions.toast("ok", "Đã tải ảnh lên")); }
      catch (e) { dispatch(actions.toast("error", `${f.name}: ${(e as Error).message}`)); }
    }
  };
  return (
    <>
      <PageHead title="Thư viện ảnh">
        <input ref={input} type="file" multiple hidden onChange={(e) => e.target.files && uploadAll(e.target.files)} />
        <button className="btn btn-primary min-h-11" onClick={() => input.current?.click()} disabled={up.isPending}><Icon name="plus" size={16} /> {up.isPending ? "Đang tải…" : "Tải ảnh lên"}</button>
      </PageHead>
      <input className="input mb-3 sm:max-w-sm" type="search" placeholder="Tìm ảnh theo mô tả" aria-label="Tìm ảnh" value={q} onChange={(e) => setQ(e.target.value)} />
      <div onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); uploadAll(e.dataTransfer.files); }}
        className={`rounded-2xl border-2 border-dashed p-3 sm:p-4 min-h-60 ${drag ? "border-accent bg-paper" : "border-muted/50"}`}>
        {isLoading && <p className="text-muted">Đang tải…</p>}
        {!isLoading && !data?.items.length && <p className="text-center text-muted font-bold py-10 sm:py-16">Chưa có ảnh. Bấm “Tải ảnh lên”.</p>}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5 sm:gap-4">
          {data?.items.map((m) => (
            <button key={m.id} type="button" onClick={() => setSel(m.id)} className="card p-2 grid gap-1.5 text-left min-w-0" aria-label={`Mở ảnh: ${m.alt || "chưa có mô tả"}`}>
              {m.mime.startsWith("image/") ? <img src={m.url} alt={m.alt ?? ""} className="aspect-square w-full object-cover rounded-lg" loading="lazy" /> : <div className="aspect-square grid place-items-center bg-bg rounded-lg font-bold">{m.mime.split("/")[1]}</div>}
              <span className={`block text-xs truncate ${m.alt ? "font-semibold" : "text-danger"}`}>{m.alt || "Chưa có mô tả"}</span>
            </button>
          ))}
        </div>
      </div>
      <Sheet open={!!current} onClose={() => setSel(null)} title="Chi tiết ảnh">
        {current && <Detail key={current.id} m={current} onClose={() => setSel(null)} />}
      </Sheet>
    </>
  );
}
