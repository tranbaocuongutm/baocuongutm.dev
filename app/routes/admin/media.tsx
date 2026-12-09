import { useQueryClient, useMutation } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { api } from "~/lib/api-client";
import type { Route } from "./+types/media";
import { requirePerm } from "~/lib/auth.server";
import { PageHead } from "~/components/admin/ui";
import { useMedia, useUpload } from "~/components/admin/MediaPicker";
import { actions, useAppDispatch } from "~/store";
import { Icon } from "~/components/admin/icons";

export function loader({ context }: Route.LoaderArgs) { requirePerm(context, "media.write"); return null; }
export const meta = () => [{ title: "Media — CMS" }];

export default function Media() {
  const [q, setQ] = useState("");
  const { data, isLoading } = useMedia(q);
  const up = useUpload();
  const qc = useQueryClient();
  const dispatch = useAppDispatch();
  const del = useMutation({ mutationFn: (id: string) => api(`/api/admin/media?id=${id}`, { method: "DELETE" }), onSuccess: () => qc.invalidateQueries({ queryKey: ["media"] }) });
  const alt = useMutation({
    mutationFn: (v: { id: string; alt?: string; ai?: boolean }) => api<{ alt: string | null; renamed: boolean; key: string }>(`/api/admin/media`, { method: "PATCH", json: v }),
    onSuccess: (r, v) => {
      qc.invalidateQueries({ queryKey: ["media"] });
      dispatch(actions.toast("ok", v.ai ? `AI: “${r.alt}”${r.renamed ? ` → ${r.key.split("/").pop()}` : ""}` : "Đã lưu mô tả ảnh"));
    },
    onError: (e) => dispatch(actions.toast("error", (e as Error).message)),
  });
  const editAlt = (m: { id: string; alt: string | null }) => {
    const v = prompt("Mô tả ảnh (alt) — dùng cho Google Hình ảnh và người khiếm thị:", m.alt ?? "");
    if (v !== null) alt.mutate({ id: m.id, alt: v });
  };
  const abs = (u: string) => (u.startsWith("http") ? u : location.origin + u);
  const input = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const uploadAll = async (files: FileList | File[]) => {
    for (const f of Array.from(files)) {
      try { await up.mutateAsync(f); dispatch(actions.toast("ok", `Đã tải ${f.name}`)); }
      catch (e) { dispatch(actions.toast("error", `${f.name}: ${(e as Error).message}`)); }
    }
  };
  return (
    <>
      <PageHead title="Thư viện media">
        <input className="input max-w-xs" placeholder="Tìm…" value={q} onChange={(e) => setQ(e.target.value)} />
        <input ref={input} type="file" multiple hidden onChange={(e) => e.target.files && uploadAll(e.target.files)} />
        <button className="btn btn-primary" onClick={() => input.current?.click()} disabled={up.isPending}>{up.isPending ? "Đang tải…" : "Tải lên"}</button>
      </PageHead>
      <div onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); uploadAll(e.dataTransfer.files); }}
        className={`rounded-2xl border-2 border-dashed p-3 sm:p-4 min-h-60 ${drag ? "border-accent bg-paper" : "border-muted/50"}`}>
        {isLoading && <p className="text-muted">Đang tải…</p>}
        {!isLoading && !data?.items.length && <p className="text-center text-muted font-bold py-10 sm:py-16">Kéo thả ảnh vào đây để tải lên R2.</p>}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 sm:gap-4">
          {data?.items.map((m) => (
            <figure key={m.id} className="card p-2 grid gap-1">
              {m.mime.startsWith("image/") ? <img src={m.url} alt={m.alt ?? ""} className="aspect-square object-cover rounded-lg" loading="lazy" /> : <div className="aspect-square grid place-items-center bg-bg rounded-lg font-bold">{m.mime.split("/")[1]}</div>}
              <figcaption className="grid text-xs" title={m.filename}>
                <span className="truncate font-semibold">{m.filename}</span>
                <span className={`truncate ${m.alt ? "text-muted" : "text-danger"}`}>{m.alt || "Chưa có mô tả (alt)"}</span>
              </figcaption>
              <div className="flex gap-1">
                <button className="btn btn-sm btn-ghost !px-2" onClick={() => { navigator.clipboard.writeText(abs(m.url)); dispatch(actions.toast("info", "Đã chép link")); }}>Link</button>
                {m.mime.startsWith("image/") && <button className="btn btn-sm btn-ghost !px-2" onClick={() => editAlt(m)}>Alt</button>}
                {m.mime.startsWith("image/") && <button className="btn btn-sm btn-ghost !px-2" title="AI nhìn ảnh, viết alt và đặt lại tên tệp" aria-label="AI đặt tên" disabled={alt.isPending} onClick={() => alt.mutate({ id: m.id, ai: true })}><Icon name="ai" size={15} /></button>}
                <button className="btn btn-sm btn-ghost !px-2" onClick={() => { navigator.clipboard.writeText(`![${m.alt ?? ""}](${m.url})`); dispatch(actions.toast("info", "Đã chép Markdown")); }}>MD</button>
                <button className="btn btn-sm btn-ghost !px-2 text-danger ml-auto" aria-label="Xoá tệp" onClick={() => confirm("Xoá tệp này khỏi R2?") && del.mutate(m.id)}><Icon name="trash" size={15} /></button>
              </div>
            </figure>
          ))}
        </div>
      </div>
    </>
  );
}
