// Thư viện ảnh: lưới, tìm, tải lên nhiều ảnh, xem chi tiết, sao chép liên kết.
// Danh sách = loader của /api/media (route "uploadMedia", GET); tải lên = action POST của cùng route (trường "file").
// Lưu ý: cầu nối chỉ có GET/POST, còn sửa alt (PATCH) và xoá (DELETE) của /api/media cần phương thức khác → chưa làm được trong Mini App.
import { useCallback, useEffect, useRef, useState } from "react";
import { Copy, ExternalLink, Image as ImageIcon, Plus, Search, Sparkles, Trash2 } from "lucide-react";
import { fmtDateTime } from "~/lib/time";
import { Empty, ErrorState, Head, Sk, confirmTg, haptic, useApp, useLoad } from "../kit";
import { useStableAdm } from "./crm";

type Item = { id: string; key: string; filename: string; mime: string; size: number; alt: string | null; created_at: number; url: string };

const CSS = `
.px-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
.px-cell{position:relative;aspect-ratio:1;border-radius:10px;overflow:hidden;background:var(--sec);display:grid;place-items:center;color:var(--hint);font-size:12px;font-weight:600;padding:0;width:100%}
.px-cell img{width:100%;height:100%;object-fit:cover;display:block}
.px-cell i{position:absolute;left:4px;bottom:4px;font-style:normal;font-size:10px;background:rgba(0,0,0,.55);color:#fff;border-radius:6px;padding:1px 5px}
.px-big{width:100%;max-height:60dvh;object-fit:contain;border-radius:12px;background:var(--bg2);display:block}
.px-ib{width:44px;height:44px;display:grid;place-items:center;border-radius:50%;background:var(--sec);flex:none;color:var(--acc)}
.px-kv{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;min-height:44px;padding:10px 14px;border-bottom:1px solid var(--sep)}.px-kv:last-child{border-bottom:0}
.px-kv>span:first-child{color:var(--hint);font-size:13px;flex:none}.px-kv>span:last-child{font-weight:600;text-align:right;min-width:0;overflow-wrap:anywhere}
.px-prog{height:6px;border-radius:999px;background:var(--bg2);overflow:hidden}.px-prog>i{display:block;height:100%;background:var(--acc);transition:width .2s}
`;

const abs = (u: string) => (u.startsWith("http") ? u : `${location.origin}${u}`);
const bytes = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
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

export function MediaSection({ close }: { close: () => void }) {
  const adm = useStableAdm();
  const { say } = useApp();
  const [q, setQ] = useState("");
  const [dq, setDq] = useState("");
  const [sel, setSel] = useState<Item | null>(null);
  const [up, setUp] = useState<{ done: number; total: number; name: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { const t = setTimeout(() => setDq(q.trim()), 300); return () => clearTimeout(t); }, [q]);
  const fn = useCallback(() => adm<{ items: Item[] }>("uploadMedia", { query: { q: dq } }).then((r) => r.data.items), [adm, dq]);
  const l = useLoad(fn);

  const upload = async (files: File[]): Promise<void> => {
    if (!files.length || up) return;
    let ok = 0;
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      setUp({ done: i, total: files.length, name: f.name });
      try {
        const fd = new FormData();
        fd.set("file", f, f.name);
        await adm("uploadMedia", { form: fd, ms: 180000 });
        ok++;
      } catch (e) { say(`${f.name}: ${(e as Error).message}`, "error"); haptic("err"); }
    }
    setUp(null);
    if (ok) { haptic("ok"); say(ok === files.length ? `Đã tải lên ${ok} ảnh` : `Đã tải lên ${ok}/${files.length} ảnh`); l.reload(); }
  };

  if (sel) return <Detail item={sel} onBack={() => { setSel(null); l.reload(); }} />;
  const items = l.data;
  return (
    <>
      <style>{CSS}</style>
      <Head title="Thư viện ảnh" back={close} right={<button className="px-ib" disabled={!!up} onClick={() => input.current?.click()} aria-label="Tải ảnh lên"><Plus size={22} /></button>} />
      <input ref={input} type="file" accept="image/*,application/pdf,video/mp4" multiple hidden onChange={(e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ""; void upload(fs); }} />
      <div className="search" style={{ marginBottom: 12 }}><Search size={16} /><input type="search" enterKeyHint="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm theo tên hoặc mô tả…" aria-label="Tìm ảnh" /></div>
      {up && (
        <div className="card" role="status">
          <div className="inrow between"><small>Đang tải {Math.min(up.done + 1, up.total)}/{up.total}: {up.name}</small><span className="spin" style={{ width: 18, height: 18 }} /></div>
          <div className="px-prog"><i style={{ width: `${(up.done / up.total) * 100}%` }} /></div>
          <small className="hint">Ảnh chưa có mô tả sẽ được AI viết mô tả nên có thể mất vài giây mỗi ảnh.</small>
        </div>
      )}
      {l.loading && !items ? (
        <div className="px-grid" aria-busy="true">{Array.from({ length: 12 }, (_, i) => <div key={i} style={{ aspectRatio: "1" }}><Sk h="100%" r={10} /></div>)}</div>
      ) : l.error && !items ? <ErrorState text={l.error} retry={l.reload} /> : items && (
        !items.length ? <Empty icon={ImageIcon} text={dq ? "Không có ảnh nào khớp." : "Chưa có ảnh nào."} action={dq ? undefined : "Tải ảnh lên"} onAction={() => input.current?.click()} /> : (
          <div className="px-grid" style={l.loading ? { opacity: 0.6 } : undefined}>
            {items.map((m) => (
              <button key={m.id} className="px-cell" onClick={() => { haptic("tap"); setSel(m); }} aria-label={m.alt || m.filename}>
                {m.mime.startsWith("image/") ? <img src={m.url} alt={m.alt ?? ""} loading="lazy" /> : <span>{m.mime.split("/")[1] ?? "tệp"}</span>}
                {!m.alt && m.mime.startsWith("image/") && <i>Chưa alt</i>}
              </button>
            ))}
          </div>
        )
      )}
    </>
  );
}

function Detail({ item: init, onBack }: { item: Item; onBack: () => void }) {
  const { say, adm } = useApp();
  const [m, setM] = useState(init);
  const [alt, setAlt] = useState(init.alt ?? "");
  const [busy, setBusy] = useState<"" | "save" | "ai" | "del">("");
  const [dim, setDim] = useState("");
  const patch = async (ai: boolean) => {
    setBusy(ai ? "ai" : "save");
    try {
      const r = await adm<{ alt: string | null; key: string; url: string; renamed: boolean }>("uploadMedia", { method: "PATCH", json: ai ? { id: m.id, ai: true } : { id: m.id, alt } });
      setM({ ...m, alt: r.data.alt, key: r.data.key, url: r.data.url }); setAlt(r.data.alt ?? "");
      say(ai ? "AI đã viết mô tả" : "Đã lưu mô tả", "success");
    } catch (e) { say((e as Error).message, "error"); } finally { setBusy(""); }
  };
  const del = async () => {
    if (!(await confirmTg("Xoá vĩnh viễn tệp này? Bài viết đang dùng ảnh sẽ bị mất ảnh."))) return;
    setBusy("del");
    try { await adm("uploadMedia", { method: "DELETE", query: { id: m.id } }); say("Đã xoá", "success"); onBack(); }
    catch (e) { say((e as Error).message, "error"); setBusy(""); }
  };
  const isImg = m.mime.startsWith("image/");
  const url = abs(m.url);
  const doCopy = async (text: string, what: string) => { const ok = await copy(text); haptic(ok ? "ok" : "err"); say(ok ? `Đã sao chép ${what}` : "Không sao chép được, hãy giữ để chọn và chép tay", ok ? "info" : "error"); };
  return (
    <>
      <style>{CSS}</style>
      <Head title="Chi tiết ảnh" back={onBack} />
      {isImg ? <img className="px-big" src={m.url} alt={m.alt ?? ""} onLoad={(e) => setDim(`${e.currentTarget.naturalWidth} × ${e.currentTarget.naturalHeight} px`)} /> : <Empty icon={ImageIcon} text={m.mime} />}
      <div className="actions" style={{ marginTop: 12 }}>
        <button className="ghost" onClick={() => void doCopy(url, "liên kết")}><Copy size={16} /> Chép URL</button>
        {isImg && <button className="ghost" onClick={() => void doCopy(`![${m.alt ?? ""}](${m.url})`, "Markdown")}><Copy size={16} /> Chép Markdown</button>}
        <a className="ghost" href={url} target="_blank" rel="noreferrer" style={{ textDecoration: "none", color: "var(--link)" }}><ExternalLink size={16} /> Mở ảnh</a>
      </div>
      <h2>Thông tin</h2>
      <div className="list">
        <div className="px-kv"><span>Tên tệp</span><span>{m.filename}</span></div>
        {dim && <div className="px-kv"><span>Kích thước ảnh</span><span>{dim}</span></div>}
        <div className="px-kv"><span>Dung lượng</span><span>{bytes(m.size)}</span></div>
        <div className="px-kv"><span>Định dạng</span><span>{m.mime}</span></div>
        <div className="px-kv"><span>Tải lên</span><span>{fmtDateTime(m.created_at)}</span></div>
        <div className="px-kv"><span>URL</span><span className="small">{url}</span></div>
      </div>
      <h2>Mô tả ảnh (alt)</h2>
      <div className="card">
        <textarea className="input" rows={3} maxLength={200} value={alt} placeholder="Mô tả ngắn nội dung ảnh, giúp SEO và người khiếm thị" onChange={(e) => setAlt(e.target.value)} style={{ width: "100%" }} />
        <div className="actions" style={{ marginTop: 8 }}>
          <button className="btn" disabled={!!busy || alt === (m.alt ?? "")} onClick={() => void patch(false)}>{busy === "save" ? "Đang lưu…" : "Lưu mô tả"}</button>
          {isImg && <button className="ghost" disabled={!!busy} onClick={() => void patch(true)}><Sparkles size={16} /> {busy === "ai" ? "AI đang xem…" : "AI viết mô tả"}</button>}
        </div>
      </div>
      <button className="ghost danger" style={{ width: "100%", marginTop: 12 }} disabled={!!busy} onClick={() => void del()}><Trash2 size={16} /> {busy === "del" ? "Đang xoá…" : "Xoá tệp"}</button>
      <button className="ghost" style={{ width: "100%", marginTop: 12 }} onClick={onBack}>Quay lại thư viện</button>
    </>
  );
}
