import { useState } from "react";
import { Check, ChevronRight, FileText, Globe, Mail, Plus, RefreshCw, Sparkles, Users } from "lucide-react";
import { Sk, type Tab, haptic, tg, useApp } from "../kit";

export function Home({ refreshing, reload }: { refreshing: boolean; reload: () => void }) {
  const { boot, go } = useApp();
  const s = boot.stats, p = s.posts;
  const [series, setSeries] = useState<"leads" | "mail" | "posts">("leads");
  const card = (label: string, value: number, sub: string, tab: Tab, Icon: typeof FileText, warn = false) => (
    <button className="stat" onClick={() => { haptic("tap"); go(tab); }}>
      <Icon size={18} className={warn ? "warn" : "accent"} />
      <b>{value}</b><span>{label}</span><small>{sub}</small>
    </button>
  );
  return (
    <>
      <header className="head">
        <div><small className="hint">Xin chào</small><h1>{boot.me.name}</h1></div>
        <button className="icon" aria-label="Làm mới" disabled={refreshing} onClick={() => { haptic("tap"); reload(); }}><RefreshCw size={18} className={refreshing ? "rot" : ""} /></button>
      </header>
      {refreshing ? (
        <>
          <div className="grid">{[0, 1, 2, 3].map((i) => <div key={i} className="stat"><Sk h={18} w={18} r={9} /><Sk h={28} w={50} /><Sk h={13} w="70%" /><Sk h={11} w="55%" /></div>)}</div>
          <div className="card" style={{ marginTop: 12 }}><Sk h={14} w="40%" /><Sk h={110} r={12} /><Sk h={10} /></div>
        </>
      ) : (
        <>
          <div className="grid">
            {card("Bài đã đăng", p.published ?? 0, `${(p.draft ?? 0) + (p.review ?? 0)} nháp · ${p.scheduled ?? 0} hẹn giờ`, "posts", FileText)}
            {card("Việc đang mở", s.tasks, s.late ? `${s.late} quá hạn` : "không có việc trễ", "tasks", Check, s.late > 0)}
            {card("Khách", s.leads, `${s.leadsWeek} mới trong 7 ngày`, "people", Users)}
            {card("Thư chưa đọc", s.unread, "hello@baocuongutm.dev", "people", Mail, s.unread > 0)}
          </div>
          <div className="card" style={{ marginTop: 12 }}>
            <div className="chips tight">
              {([["leads", "Khách"], ["mail", "Thư"], ["posts", "Bài đăng"]] as const).map(([k, l]) => (
                <button key={k} className={series === k ? "on" : ""} onClick={() => { haptic("tap"); setSeries(k); }}>{l}</button>
              ))}
            </div>
            <BarChart days={boot.charts.days} values={boot.charts[series]} key={series} />
          </div>
          <PostRatio posts={p} />
        </>
      )}
      {s.needEn > 0 && <p className="note"><Globe size={16} /> {s.needEn} bài đang chờ AI dịch sang tiếng Anh (2 bài mỗi 5 phút).</p>}
      <h2>Làm nhanh</h2>
      <div className="list">
        <button className="row" onClick={() => go("posts")}><Sparkles size={18} className="accent" /><span className="grow">Viết bài mới từ ý tưởng</span><ChevronRight size={16} className="hint" /></button>
        <button className="row" onClick={() => go("tasks")}><Plus size={18} className="accent" /><span className="grow">Thêm việc, đặt nhắc lịch</span><ChevronRight size={16} className="hint" /></button>
        <button className="row" onClick={() => tg()?.openLink?.(`${boot.site}/admin`)}><Globe size={18} className="accent" /><span className="grow">Mở trang quản trị đầy đủ</span><ChevronRight size={16} className="hint" /></button>
      </div>
    </>
  );
}

export const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

export function BarChart({ days, values }: { days: string[]; values: number[] }) {
  const [sel, setSel] = useState(values.length - 1);
  const W = 280, H = 104, top = 14, slot = W / Math.max(values.length, 1), bw = Math.min(14, slot - 6);
  const max = Math.max(1, ...values);
  const total = values.reduce((a, b) => a + b, 0);
  return (
    <div>
      <div className="inrow between" style={{ marginBottom: 6 }}>
        <small className="hint">{days[sel] ? dm(days[sel]) : ""}</small>
        <b>{values[sel] ?? 0}</b>
        <small className="hint">Tổng 14 ngày: {total}</small>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Biểu đồ cột 14 ngày" className="chart">
        <line x1="0" x2={W} y1={H - 0.5} y2={H - 0.5} stroke="var(--sep)" />
        {values.map((v, i) => {
          const h = v ? Math.max(3, (v / max) * (H - top)) : 2;
          const x = i * slot + (slot - bw) / 2;
          return (
            <g key={i} onClick={() => { haptic("tap"); setSel(i); }} style={{ cursor: "pointer" }}>
              <rect x={i * slot} y={0} width={slot} height={H} fill="transparent" role="button" aria-label={`${days[i] ? dm(days[i]) : ""}: ${v}`} />
              <rect x={x} y={H - h} width={bw} height={h} rx={3} fill="var(--acc)" opacity={i === sel ? 1 : 0.4} className="bar" style={{ animationDelay: `${i * 20}ms` }} />
            </g>
          );
        })}
      </svg>
      <div className="inrow between"><small className="hint">{days[0] ? dm(days[0]) : ""}</small><small className="hint">{days.length ? dm(days[days.length - 1]) : ""}</small></div>
    </div>
  );
}

export function PostRatio({ posts }: { posts: Record<string, number> }) {
  const parts = [["Đã đăng", posts.published ?? 0, "#18a957"], ["Nháp", (posts.draft ?? 0) + (posts.review ?? 0), "#9aa0a6"], ["Hẹn giờ", posts.scheduled ?? 0, "#2f80ed"]] as const;
  const total = parts.reduce((a, p) => a + p[1], 0);
  return (
    <div className="card" style={{ marginTop: 12 }}>
      <b>Tỉ lệ trạng thái bài</b>
      {total === 0 ? <small className="hint">Chưa có bài nào.</small> : (
        <div className="ratio" role="img" aria-label={parts.map((p) => `${p[0]} ${p[1]}`).join(", ")}>
          {parts.map(([l, n, c]) => n > 0 && <i key={l} style={{ width: `${(n / total) * 100}%`, background: c }} />)}
        </div>
      )}
      <div className="legend">{parts.map(([l, n, c]) => <span key={l}><i style={{ background: c }} />{l} <b>{n}</b></span>)}</div>
    </div>
  );
}

// ───────── Bài viết ─────────
