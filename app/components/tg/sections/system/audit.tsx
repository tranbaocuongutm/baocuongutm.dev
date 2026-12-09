// Nhật ký hệ thống ← app/routes/admin/audit.tsx
import { useCallback, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, History, Search } from "lucide-react";
import { fmtDateTime } from "~/lib/time";
import { Empty, ErrorState, Head, Sheet, SkRows, haptic, useApp, useLoad } from "../../kit";
import { Css } from "./shared";

type Row = { id: number; action: string; entity: string | null; entity_id: string | null; meta: string | null; ip: string | null; at: number; user: string | null };
const GROUP: Record<string, string> = {
  user: "Người dùng", post: "Bài viết", page: "Trang", poster: "Poster", media: "Media", theme: "Giao diện", extension: "Tiện ích", settings: "Cài đặt",
  telegram: "Telegram", token: "Mã API", library: "Thư viện", crm: "CRM", auth: "Đăng nhập", login: "Đăng nhập", seo: "SEO", newsletter: "Email",
};
const grp = (a: string) => a.split(".")[0];
const grpLabel = (g: string) => GROUP[g] ?? g;
const pretty = (m: string | null) => { if (!m) return ""; try { return JSON.stringify(JSON.parse(m), null, 2); } catch { return m; } };
const dayKey = (ts: number) => fmtDateTime(ts).slice(0, 10);

export function AuditSection({ close }: { close: () => void }) {
  const { adm } = useApp();
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [g, setG] = useState("");
  const [sel, setSel] = useState<Row | null>(null);
  const fn = useCallback(async () => (await adm<{ rows: Row[]; page: number }>("audit", { query: { page } })).data, [adm, page]);
  const l = useLoad(fn);
  const rows = l.data?.rows;
  const groups = useMemo(() => [...new Set((rows ?? []).map((r) => grp(r.action)))], [rows]);
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (rows ?? []).filter((r) => (!g || grp(r.action) === g) && (!s || [r.action, r.user, r.entity, r.entity_id, r.ip, r.meta].join(" ").toLowerCase().includes(s)));
  }, [rows, q, g]);
  const go = (p: number) => { haptic("tap"); setPage(p); setG(""); setQ(""); };
  return (
    <>
      <Css />
      <Head title="Nhật ký" back={close} />
      {l.loading && !rows ? <SkRows n={7} /> : l.error && !rows ? <ErrorState text={l.error} retry={l.reload} /> : rows && (
        <div style={{ opacity: l.loading ? 0.6 : 1 }}>
          <label className="search" style={{ marginBottom: 10 }}><Search size={16} className="hint" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm người, hành động, IP…" aria-label="Tìm trong nhật ký" /></label>
          {groups.length > 1 && (
            <div className="chips">
              <button className={!g ? "on" : ""} onClick={() => setG("")}>Tất cả</button>
              {groups.map((x) => <button key={x} className={g === x ? "on" : ""} onClick={() => setG(x)}>{grpLabel(x)}</button>)}
            </div>
          )}
          {!shown.length ? <Empty icon={History} text={rows.length ? "Không có dòng nào khớp bộ lọc." : "Chưa có hoạt động nào."} /> : (
            <div className="px-tl">
              {shown.map((r, i) => (
                <div key={r.id}>
                  {(i === 0 || dayKey(shown[i - 1].at) !== dayKey(r.at)) && <h2 style={{ margin: "0 0 6px" }}>{dayKey(r.at)}</h2>}
                  <button style={{ display: "block", width: "100%", minHeight: 44 }} onClick={() => { haptic("tap"); setSel(r); }}>
                    <span style={{ display: "flex", gap: 8, alignItems: "baseline", justifyContent: "space-between" }}>
                      <b style={{ wordBreak: "break-word" }}>{r.action}</b><small className="hint nw">{fmtDateTime(r.at).slice(11)}</small>
                    </span>
                    <small className="hint" style={{ display: "block" }}>{r.user ?? "Hệ thống"}{r.entity ? ` · ${r.entity}${r.entity_id ? ` ${r.entity_id}` : ""}` : ""}</small>
                  </button>
                </div>
              ))}
            </div>
          )}
          {(page > 1 || rows.length === 100) && (
            <div className="actions" style={{ marginTop: 16 }}>
              <button className="ghost px-btn" disabled={page <= 1} onClick={() => go(page - 1)}><ChevronLeft size={16} /> Mới hơn</button>
              <button className="ghost px-btn" disabled={rows.length < 100} onClick={() => go(page + 1)}>Cũ hơn <ChevronRight size={16} /></button>
            </div>
          )}
          <p className="hint small pad0">Trang {page} · 100 dòng mỗi trang · Giờ Việt Nam</p>
        </div>
      )}
      {sel && (
        <Sheet close={() => setSel(null)}>
          <h3 style={{ wordBreak: "break-word" }}>{sel.action}</h3>
          <div className="list">
            <div className="row"><span className="grow hint">Lúc</span><span>{fmtDateTime(sel.at)}</span></div>
            <div className="row"><span className="grow hint">Người thực hiện</span><span>{sel.user ?? "Hệ thống"}</span></div>
            {sel.entity && <div className="row"><span className="grow hint">Đối tượng</span><span className="px-mono" style={{ textAlign: "right" }}>{sel.entity}{sel.entity_id ? ` · ${sel.entity_id}` : ""}</span></div>}
            {sel.ip && <div className="row"><span className="grow hint">IP</span><span className="px-mono">{sel.ip}</span></div>}
          </div>
          {sel.meta && <pre className="px-mono" style={{ background: "var(--bg2)", borderRadius: 12, padding: 12, margin: 0, whiteSpace: "pre-wrap" }}>{pretty(sel.meta)}</pre>}
        </Sheet>
      )}
    </>
  );
}
