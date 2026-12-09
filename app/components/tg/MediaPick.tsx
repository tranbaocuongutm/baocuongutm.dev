// Bảng chọn ảnh dùng chung (ảnh bìa bài, nền poster, ảnh trong trang/khối): tìm, tải ảnh mới lên.
import { useRef } from "react";
import { Image as ImageIcon, Upload } from "lucide-react";
import type { MediaItem } from "~/components/admin/MediaPicker";
import { useAdmQuery, useRefresh, useTg } from "./core";
import { Btn, Empty, Sheet, Sk, SearchBox, useSearch } from "./ui";
import { useState } from "react";

export type { MediaItem };

export function useMediaList(q: string) {
  return useAdmQuery<{ items: MediaItem[] }>("uploadMedia", { query: { q } });
}

/** Tải một tệp lên thư viện ảnh qua cầu nối → trả về ảnh vừa tạo */
export function useUploadMedia() {
  const { adm } = useTg();
  const refresh = useRefresh();
  return async (file: File) => {
    const fd = new FormData();
    fd.set("file", file);
    const r = await adm<MediaItem>("uploadMedia", { form: fd, ms: 120000 });
    await refresh("uploadMedia", "media");
    return r.data;
  };
}

export function MediaPick({ open, onClose, onPick, current, accept = "image/" }: { open: boolean; onClose: () => void; onPick: (m: MediaItem) => void; current?: string | null; accept?: string }) {
  const { say } = useTg();
  const [q, dq, setQ] = useSearch();
  const list = useMediaList(dq);
  const upload = useUploadMedia();
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const items = (list.data?.items ?? []).filter((m) => m.mime.startsWith(accept));
  const onFile = async (f?: File) => {
    if (!f) return;
    setBusy(true);
    try { const m = await upload(f); onPick(m); onClose(); say("Đã tải ảnh lên", "ok"); }
    catch (e) { say((e as Error).message, "error"); } finally { setBusy(false); }
  };
  return (
    <Sheet open={open} onClose={onClose} title="Chọn ảnh" tall
      footer={<Btn kind="primary" full icon={Upload} loading={busy} onClick={() => file.current?.click()}>Tải ảnh mới lên</Btn>}>
      <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void onFile(f); }} />
      <SearchBox value={q} onChange={setQ} placeholder="Tìm theo mô tả ảnh" />
      {list.data === undefined ? (
        <div className="grid grid-cols-3 gap-1.5">{Array.from({ length: 9 }, (_, i) => <Sk key={i} h={100} r={10} />)}</div>
      ) : !items.length ? (
        <Empty icon={ImageIcon} text={dq ? "Không có ảnh nào khớp." : "Chưa có ảnh nào."} />
      ) : (
        <div className="grid grid-cols-3 gap-1.5">
          {items.map((m) => (
            <button key={m.id} type="button" onClick={() => { onPick(m); onClose(); }} aria-label={m.alt || m.filename}
              className={`relative aspect-square overflow-hidden rounded-[10px] bg-fill ${current === m.id || current === m.key ? "ring-3 ring-accent" : ""}`}>
              <img src={m.url} alt="" loading="lazy" className="size-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </Sheet>
  );
}
