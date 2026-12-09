// /admin/tg/media — Thư viện ảnh
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { Copy, ExternalLink, Image as ImageIcon, Plus, Sparkles, Trash2 } from "lucide-react";
import { fmtDateTime } from "~/lib/time";
import { confirmTg, haptic, useAdmAction, useAdmQuery, useRefresh, useTg } from "~/components/tg/core";
import { useUploadMedia } from "~/components/tg/MediaPick";
import { Btn, Card, Empty, Group, List, QueryView, Screen, SearchBox, Sheet, Sk, useSearch } from "~/components/tg/ui";

type Item = { id: string; key: string; filename: string; mime: string; size: number; alt: string | null; created_at: number; url: string };
type Data = { items: Item[] };

const abs = (u: string) => (u.startsWith("http") ? u : location.origin + u);
const bytes = (n: number) => (n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB");
async function copy(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* thử cách cũ */ }
  try {
    const t = document.createElement("textarea");
    t.value = text; t.style.position = "fixed"; t.style.opacity = "0";
    document.body.appendChild(t); t.select();
    const ok = document.execCommand("copy");
    t.remove();
    return ok;
  } catch { return false; }
}

const GridSk = () => (
  <div className="grid grid-cols-3 gap-1.5" aria-busy="true">
    {Array.from({ length: 12 }, (_, i) => <div key={i} className="aspect-square"><Sk h="100%" r={10} /></div>)}
  </div>
);

export default function MediaScreen() {
  const { say } = useTg();
  const [sp, setSp] = useSearchParams();
  const urlQ = sp.get("q") ?? "";
  const id = sp.get("id");
  const [q, dq, setQ] = useSearch(urlQ);
  const list = useAdmQuery<Data>("uploadMedia", { query: { q: dq } });
  const upload = useUploadMedia();
  const refresh = useRefresh();
  const input = useRef<HTMLInputElement>(null);
  const [up, setUp] = useState<{ done: number; total: number; name: string } | null>(null);

  // Ghi ô tìm lên URL (thay thế, giữ ?id=)
  useEffect(() => {
    if (dq === urlQ) return;
    setSp((p) => { const n = new URLSearchParams(p); if (dq) n.set("q", dq); else n.delete("q"); return n; }, { replace: true });
  }, [dq]); // eslint-disable-line react-hooks/exhaustive-deps

  // Mở chi tiết = thêm vào lịch sử (Back đóng lại); đóng = thay thế
  const openItem = (v: string | null) => setSp((p) => { const n = new URLSearchParams(p); if (v) n.set("id", v); else n.delete("id"); return n; }, { replace: true });

  const onFiles = async (files: File[]) => {
    if (!files.length || up) return;
    let ok = 0;
    for (let i = 0; i < files.length; i++) {
      setUp({ done: i, total: files.length, name: files[i].name });
      try { await upload(files[i]); ok++; } catch (e) { say(files[i].name + ": " + (e as Error).message, "error"); haptic("err"); }
    }
    setUp(null);
    if (ok) { haptic("ok"); say(ok === files.length ? "Đã tải lên " + ok + " ảnh" : "Đã tải lên " + ok + "/" + files.length + " ảnh", "ok"); }
    await refresh("uploadMedia", "media");
  };

  // Ảnh đang mở có thể không nằm trong kết quả tìm → đọc thêm danh sách đầy đủ
  const found = list.data?.items.find((m) => m.id === id);
  const full = useAdmQuery<Data>("uploadMedia", { query: { q: "" } }, { enabled: !!id && !found && list.data !== undefined });
  const current = found ?? full.data?.items.find((m) => m.id === id) ?? null;

  return (
    <Screen title="Thư viện ảnh" back right={
      <button type="button" disabled={!!up} onClick={() => input.current?.click()} aria-label="Tải ảnh lên"
        className="grid size-11 place-items-center rounded-full bg-fill text-[var(--link)] disabled:opacity-50"><Plus size={22} /></button>
    }>
      <input ref={input} type="file" accept="image/*,application/pdf,video/mp4" multiple hidden
        onChange={(e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ""; void onFiles(fs); }} />
      <SearchBox value={q} onChange={setQ} placeholder="Tìm theo tên hoặc mô tả ảnh" />
      {up && (
        <Card className="mb-3 grid gap-2">
          <small className="truncate text-muted" role="status">Đang tải {Math.min(up.done + 1, up.total)}/{up.total}: {up.name}</small>
          <div className="h-1.5 overflow-hidden rounded-full bg-fill"><div className="h-full bg-accent transition-[width]" style={{ width: (up.done / up.total) * 100 + "%" }} /></div>
          <small className="text-muted">Mỗi ảnh có thể mất vài giây.</small>
        </Card>
      )}
      <QueryView q={list} skeleton={<GridSk />}
        empty={{ when: (d) => !d.items.length, icon: ImageIcon, text: dq ? "Không tìm thấy ảnh nào." : "Chưa có ảnh nào.", action: dq ? undefined : "Tải ảnh lên", onAction: () => input.current?.click() }}>
        {(d) => (
          <div className="grid grid-cols-3 gap-1.5">
            {d.items.map((m) => (
              <button key={m.id} type="button" onClick={() => { haptic("tap"); openItem(m.id); }} aria-label={m.alt || m.filename}
                className="relative grid aspect-square w-full min-w-0 place-items-center overflow-hidden rounded-[10px] bg-fill text-xs font-semibold text-muted">
                {m.mime.startsWith("image/") ? <img src={m.url} alt="" loading="lazy" className="size-full object-cover" /> : <span className="truncate px-1">{m.mime.split("/")[1] ?? "tệp"}</span>}
                {!m.alt && m.mime.startsWith("image/") && <i className="absolute bottom-1 left-1 rounded-md bg-black/55 px-1.5 py-px text-[10px] not-italic text-white">Chưa mô tả</i>}
              </button>
            ))}
          </div>
        )}
      </QueryView>
      <Sheet open={!!id} onClose={() => openItem(null)} title="Chi tiết ảnh" tall>
        {current ? <Detail key={current.id} m={current} onGone={() => openItem(null)} />
          : full.isError || (full.data && !current) ? <Empty icon={ImageIcon} text="Ảnh này không còn trong thư viện." />
          : <Sk h={240} r={12} />}
      </Sheet>
    </Screen>
  );
}

function Detail({ m, onGone }: { m: Item; onGone: () => void }) {
  const { say } = useTg();
  const [alt, setAlt] = useState(m.alt ?? "");
  const [dim, setDim] = useState("");
  const refresh = ["uploadMedia", "media"];
  const save = useAdmAction<{ alt: string | null }>("uploadMedia", { refresh, ok: "Đã lưu mô tả" });
  const ai = useAdmAction<{ alt: string | null }>("uploadMedia", { refresh, ok: "AI đã viết mô tả" });
  const del = useAdmAction("uploadMedia", { refresh, ok: "Đã xoá" });
  const isImg = m.mime.startsWith("image/");
  const url = abs(m.url);
  const busy = save.isPending || ai.isPending || del.isPending;

  const doCopy = async (text: string, what: string) => {
    const ok = await copy(text);
    haptic(ok ? "ok" : "err");
    say(ok ? "Đã sao chép " + what : "Không sao chép được", ok ? "info" : "error");
  };
  const remove = async () => {
    if (!(await confirmTg("Xoá tệp này? Bài đang dùng ảnh sẽ mất ảnh."))) return;
    del.mutate({ method: "DELETE", query: { id: m.id } }, { onSuccess: onGone });
  };
  const kv: [string, string][] = [
    ["Tên tệp", m.filename],
    ...(dim ? [["Kích thước ảnh", dim] as [string, string]] : []),
    ["Dung lượng", bytes(m.size)],
    ["Định dạng", m.mime],
    ["Tải lên", fmtDateTime(m.created_at)],
    ["Liên kết", url],
  ];
  return (
    <div className="grid gap-3">
      {isImg
        ? <img src={m.url} alt={m.alt ?? ""} onLoad={(e) => setDim(e.currentTarget.naturalWidth + " × " + e.currentTarget.naturalHeight + " px")} className="max-h-[45dvh] w-full rounded-xl bg-fill object-contain" />
        : <Empty icon={ImageIcon} text={m.mime} />}
      <div className="grid grid-cols-1 gap-2">
        <Btn full icon={Copy} onClick={() => void doCopy(url, "liên kết")}>Chép liên kết</Btn>
        {isImg && <Btn full icon={Copy} onClick={() => void doCopy("![" + (m.alt ?? "") + "](" + m.url + ")", "đoạn chèn vào bài")}>Chép để chèn vào bài</Btn>}
        <a href={url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-fill px-4 font-semibold text-[var(--link)]"><ExternalLink size={16} /> Mở ảnh</a>
      </div>
      <Group title="Mô tả ảnh">
        <Card className="grid gap-2">
          <textarea className="input w-full" rows={3} maxLength={200} value={alt} placeholder="Ví dụ: Ly cà phê sữa đá trên bàn gỗ" onChange={(e) => setAlt(e.target.value)} />
          <Btn kind="primary" full loading={save.isPending} disabled={busy || alt.trim() === (m.alt ?? "")}
            onClick={() => save.mutate({ method: "PATCH", json: { id: m.id, alt: alt.trim() } })}>Lưu mô tả</Btn>
          {isImg && <Btn full icon={Sparkles} loading={ai.isPending} disabled={busy}
            onClick={() => ai.mutate({ method: "PATCH", json: { id: m.id, ai: true } }, { onSuccess: (r) => setAlt(r.data.alt ?? "") })}>AI viết mô tả</Btn>}
        </Card>
      </Group>
      <Group title="Thông tin">
        <List>
          {kv.map(([k, v]) => (
            <div key={k} className="flex min-h-11 items-start justify-between gap-3 px-3.5 py-2.5">
              <span className="shrink-0 text-[13px] text-muted">{k}</span>
              <span className="min-w-0 break-all text-right font-semibold">{v}</span>
            </div>
          ))}
        </List>
      </Group>
      <Btn kind="danger" full icon={Trash2} loading={del.isPending} disabled={busy} onClick={() => void remove()}>Xoá tệp</Btn>
    </div>
  );
}
