// Cài đặt site ← app/routes/admin/settings.tsx (intent: site, tg-*, seo, seo-ping, category)
import { useCallback, useState, type ReactNode } from "react";
import { Bot, ChevronRight, ExternalLink, FolderTree, Globe, Plus, Search, Send, Share2, Trash2, Unlink } from "lucide-react";
import { fmtDateTime } from "~/lib/time";
import { ErrorState, Head, Primary, SkRows, confirmTg, haptic, tg as tgApp, useApp, useLoad, useMainButton } from "../../kit";
import { Css, Lbl, Pick, Switch, useRun } from "./shared";

type Soc = { kind: string; url: string };
type Data = {
  tg: { hasToken: boolean; bot: string | null; chatName: string | null; linked: boolean; events: { contact: boolean; email: boolean; login: boolean }; reply: string; strangerReply: boolean; defaultReply: string; link: string | null };
  site: { name?: string; handle?: string; bio?: { vi?: string; en?: string }; chips?: { vi?: string[]; en?: string[] }; socials?: Soc[] };
  seo: { verify: Record<string, string>; lastPing: { at: number; count: number; status: number } | null; key: boolean };
  cats: { id: string; slug: string; name: { vi?: string; en?: string } }[];
};
type Part = "site" | "tg" | "seo" | "cats";
type Ctx = { d: Data; back: () => void; reload: () => void };

const SOCIALS = [["github", "GitHub"], ["facebook", "Facebook"], ["zalo", "Zalo"], ["tiktok", "TikTok"], ["youtube", "YouTube"], ["x", "X (Twitter)"]].map(([value, label]) => ({ value, label }));
const VERIFY = [["google", "Google Search Console"], ["bing", "Bing Webmaster"], ["yandex", "Yandex Webmaster"], ["naver", "Naver Search Advisor"], ["baidu", "Baidu"], ["coccoc", "Cốc Cốc"], ["pinterest", "Pinterest"], ["facebook", "Facebook (domain)"]];

export function SiteSettingsSection({ close }: { close: () => void }) {
  const { adm } = useApp();
  const [part, setPart] = useState<Part | null>(null);
  const fn = useCallback(async () => (await adm<Data>("settings")).data, [adm]);
  const l = useLoad(fn);
  if (part && l.data) {
    const c: Ctx = { d: l.data, back: () => setPart(null), reload: l.reload };
    return <>{part === "site" ? <SiteForm {...c} /> : part === "tg" ? <TgForm {...c} /> : part === "seo" ? <SeoForm {...c} /> : <CatsForm {...c} />}</>;
  }
  const d = l.data;
  const items: { k: Part; icon: ReactNode; t: string; s: string }[] = d ? [
    { k: "site", icon: <Globe size={20} className="lead" />, t: "Hồ sơ trang", s: `${d.site.name ?? "Chưa đặt tên"} · @${d.site.handle ?? "—"}` },
    { k: "tg", icon: <Send size={20} className="lead" />, t: "Thông báo Telegram", s: d.tg.linked ? `Đã kết nối ${d.tg.chatName ?? ""}` : d.tg.hasToken ? "Chưa kết nối" : "Chưa cài bot" },
    { k: "seo", icon: <Search size={20} className="lead" />, t: "Hiển thị trên Google", s: "Báo Google khi có bài mới" },
    { k: "cats", icon: <FolderTree size={20} className="lead" />, t: "Chuyên mục", s: `${d.cats.length} chuyên mục` },
  ] : [];
  return (
    <>
      <Css />
      <Head title="Cài đặt website" back={close} />
      {l.loading && !d ? <SkRows n={4} /> : l.error && !d ? <ErrorState text={l.error} retry={l.reload} /> : d && (
        <>
          <div className="list">
            {items.map((x) => (
              <button key={x.k} className="px-sec" onClick={() => { haptic("tap"); setPart(x.k); }}>
                {x.icon}<span className="grow"><b>{x.t}</b><small className="hint" style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{x.s}</small></span><ChevronRight size={18} className="hint" />
              </button>
            ))}
          </div>
        </>
      )}
    </>
  );
}

// ───────── Hồ sơ trang ─────────
function SiteForm({ d, back, reload }: Ctx) {
  const { adm } = useApp();
  const { busy, run } = useRun();
  const s = d.site;
  const init = { name: s.name ?? "", handle: s.handle ?? "", bvi: s.bio?.vi ?? "", ben: s.bio?.en ?? "", cvi: (s.chips?.vi ?? []).join(", "), cen: (s.chips?.en ?? []).join(", ") };
  const [f, setF] = useState(init);
  const [soc, setSoc] = useState<Soc[]>(s.socials ?? []);
  const bad = !f.name.trim() || !/^[\w.]{1,40}$/.test(f.handle) || soc.some((x) => !/^https?:\/\/\S+$/.test(x.url.trim()));
  const save = async () => {
    if (bad || busy) return;
    const r = await run(() => adm("settings", { form: { intent: "site", name: f.name.trim(), handle: f.handle.trim(), "bio.vi": f.bvi, "bio.en": f.ben, "chips.vi": f.cvi, "chips.en": f.cen, socials: soc.map((x) => `${x.kind} ${x.url.trim()}`).join("\n") } }), "Đã lưu hồ sơ trang");
    if (r) { reload(); back(); }
  };
  const native = useMainButton({ text: "Lưu hồ sơ", enabled: !bad, loading: busy, onClick: () => void save() });
  return (
    <>
      <Css />
      <Head title="Hồ sơ trang" back={back} />
      <div className="card">
        <Lbl label="Tên"><input value={f.name} maxLength={80} placeholder="Ví dụ: Quán Cà Phê Nhà" onChange={(e) => setF({ ...f, name: e.target.value })} /></Lbl>
        <Lbl label="Tên tài khoản" help="Chỉ chữ, số, dấu chấm và gạch dưới."><input value={f.handle} maxLength={40} autoCapitalize="off" placeholder="Ví dụ: quancafenha" onChange={(e) => setF({ ...f, handle: e.target.value })} /></Lbl>
      </div>
      <h2>Giới thiệu</h2>
      <div className="card">
        <Lbl label="Tiếng Việt"><textarea rows={4} maxLength={400} value={f.bvi} onChange={(e) => setF({ ...f, bvi: e.target.value })} /></Lbl>
        <Lbl label="Tiếng Anh (không bắt buộc)"><textarea rows={4} maxLength={400} value={f.ben} onChange={(e) => setF({ ...f, ben: e.target.value })} /></Lbl>
      </div>
      <h2>Từ khoá ngắn</h2>
      <div className="card">
        <Lbl label="Tiếng Việt" help="Cách nhau bằng dấu phẩy, tối đa 8."><input value={f.cvi} placeholder="Ví dụ: cà phê, bánh ngọt" onChange={(e) => setF({ ...f, cvi: e.target.value })} /></Lbl>
        <Lbl label="Tiếng Anh (không bắt buộc)"><input value={f.cen} placeholder="Ví dụ: coffee, cakes" onChange={(e) => setF({ ...f, cen: e.target.value })} /></Lbl>
      </div>
      <h2>Mạng xã hội</h2>
      <div className="card">
        {soc.map((x, i) => (
          <div key={i} style={{ display: "flex", flexDirection: "column", gap: 8, paddingBottom: 10, borderBottom: "1px solid var(--sep)" }}>
            <div className="inrow nowrap">
              <div style={{ flex: 1, minWidth: 0 }}><Pick title="Chọn mạng xã hội" value={x.kind} options={SOCIALS} onChange={(v) => setSoc(soc.map((y, j) => (j === i ? { ...y, kind: v } : y)))} /></div>
              <button className="del" style={{ width: 44, height: 44 }} title="Xoá liên kết" aria-label="Xoá liên kết" onClick={() => setSoc(soc.filter((_, j) => j !== i))}><Trash2 size={17} /></button>
            </div>
            <input value={x.url} inputMode="url" autoCapitalize="off" placeholder="Ví dụ: https://facebook.com/quancafenha" aria-label="Liên kết" onChange={(e) => setSoc(soc.map((y, j) => (j === i ? { ...y, url: e.target.value } : y)))} />
          </div>
        ))}
        {soc.length < 8 && <button className="ghost px-btn" onClick={() => setSoc([...soc, { kind: "github", url: "" }])}><Plus size={16} /> Thêm liên kết</button>}
      </div>
      <div style={{ marginTop: 12 }}><Primary native={native} text="Lưu hồ sơ" disabled={bad} loading={busy} onClick={() => void save()} /></div>
    </>
  );
}

// ───────── Telegram ─────────
function TgForm({ d, back, reload }: Ctx) {
  const { adm } = useApp();
  const { busy, run } = useRun();
  const t = d.tg;
  const [ev, setEv] = useState(t.events);
  const [reply, setReply] = useState(t.reply);
  const [stranger, setStranger] = useState(t.strangerReply);
  const act = async (intent: string, ok?: string, extra: Record<string, unknown> = {}) => {
    const r = await run(() => adm<{ message?: string }>("settings", { form: { intent, ...extra } }), ok);
    if (r) reload();
    return r;
  };
  const evDirty = JSON.stringify(ev) !== JSON.stringify(t.events);
  const replyDirty = reply !== t.reply || stranger !== t.strangerReply;
  const native = useMainButton({ text: "Lưu tin trả lời", enabled: replyDirty, loading: busy, onClick: () => void act("tg-reply", "Đã lưu tin trả lời", { reply, strangerReply: stranger }), visible: replyDirty && !evDirty });
  const open = (u: string) => { const w = tgApp(); if (w?.openLink) w.openLink(u); else window.open(u, "_blank"); };
  return (
    <>
      <Css />
      <Head title="Thông báo Telegram" back={back} />
      <div className="card">
        <div className="inrow" style={{ gap: 6 }}>
          <em className={`px-tag ${t.linked ? "ok" : "warn"}`}>{t.linked ? `Đã kết nối ${t.chatName ?? ""}` : t.hasToken ? "Chưa kết nối" : "Chưa cài bot"}</em>
          {t.bot && <em className="px-tag">@{t.bot}</em>}
        </div>
        <p className="hint small" style={{ margin: 0 }}>{t.hasToken ? "Tin mới sẽ báo thẳng về Telegram." : "Chưa cài bot. Nhờ người quản trị kỹ thuật cài giúp."}</p>
        <div className="actions">
          <button className="ghost px-btn" disabled={busy || !t.hasToken} onClick={async () => { if (!t.bot || await confirmTg("Cài lại bot? Bạn sẽ cần kết nối lại.")) void act("tg-setup", "Đã cài bot"); }}><Bot size={16} /> {t.bot ? "Cài lại bot" : "Cài bot"}</button>
          {t.link && <button className="ghost px-btn" onClick={() => open(t.link!)}><ExternalLink size={16} /> Kết nối trong Telegram</button>}
          {t.linked && <button className="ghost px-btn" disabled={busy} onClick={() => void act("tg-test", "Đã gửi tin thử")}><Send size={16} /> Gửi tin thử</button>}
        </div>
      </div>
      {t.linked && (
        <>
          <h2>Loại thông báo</h2>
          <div className="list">
            {([["contact", "Tin nhắn từ khách"], ["email", "Thư mới"], ["login", "Có người đăng nhập quản trị"]] as const).map(([k, lb]) => (
              <div key={k} className="row"><span className="grow">{lb}</span><Switch on={ev[k]} label={lb} onChange={(v) => setEv({ ...ev, [k]: v })} /></div>
            ))}
          </div>
          {evDirty && <button className="btn px-btn" style={{ marginTop: 10 }} disabled={busy} onClick={() => void act("tg-events", "Đã lưu loại thông báo", { "ev.contact": ev.contact, "ev.email": ev.email, "ev.login": ev.login })}>Lưu loại thông báo</button>}
        </>
      )}
      <h2>Tự trả lời người lạ</h2>
      <div className="card">
        <div className="inrow between"><span className="grow">Bật tự trả lời<small className="hint" style={{ display: "block" }}>Mỗi người nhận tối đa 1 tin trong 6 giờ</small></span><Switch on={stranger} label="Tự trả lời người lạ" onChange={setStranger} /></div>
        <Lbl label="Tin trả lời" help="Để trống thì dùng câu có sẵn."><textarea rows={5} value={reply} maxLength={1000} placeholder={t.defaultReply} onChange={(e) => setReply(e.target.value)} /></Lbl>
        <Primary native={native} text="Lưu tin trả lời" disabled={!replyDirty} loading={busy} onClick={() => void act("tg-reply", "Đã lưu tin trả lời", { reply, strangerReply: stranger })} />
      </div>
    </>
  );
}

// ───────── SEO ─────────
function SeoForm({ d, back, reload }: Ctx) {
  const { adm } = useApp();
  const { busy, run } = useRun();
  const [v, setV] = useState<Record<string, string>>(d.seo.verify);
  const dirty = VERIFY.some(([k]) => (v[k] ?? "") !== (d.seo.verify[k] ?? ""));
  const save = async () => {
    if (!dirty || busy) return;
    const form: Record<string, string> = { intent: "seo" };
    for (const [k] of VERIFY) form[`v.${k}`] = v[k] ?? "";
    if (await run(() => adm("settings", { form }), "Đã lưu")) reload();
  };
  const native = useMainButton({ text: "Lưu", enabled: dirty, loading: busy, onClick: () => void save(), visible: dirty });
  const ping = async () => {
    if (!(await confirmTg("Báo cho Bing, Yandex và các nơi khác biết website có nội dung mới?"))) return;
    if (await run(() => adm<{ message?: string }>("settings", { form: { intent: "seo-ping" } }), "Đã gửi thông báo")) reload();
  };
  const lp = d.seo.lastPing;
  return (
    <>
      <Css />
      <Head title="Hiển thị trên Google" back={back} />
      <p className="hint small pad0">Bài mới tự động được báo cho Google và Bing.</p>
      <h2>Báo cập nhật</h2>
      <div className="card">
        <button className="ghost px-btn" disabled={busy} onClick={() => void ping()}><Share2 size={16} /> Báo cập nhật ngay</button>
        <small className="hint">{lp ? `Lần gần nhất: ${fmtDateTime(lp.at)}` : "Chưa báo lần nào"}</small>
      </div>
      <details className="card">
        <summary style={{ minHeight: 44, display: "flex", alignItems: "center", fontWeight: 600 }}>Nâng cao: xác nhận quyền sở hữu website</summary>
        <p className="hint small" style={{ margin: "0 0 8px" }}>Dán mã do Google cấp. Không bắt buộc.</p>
        {VERIFY.map(([k, lb]) => <Lbl key={k} label={`${lb} (không bắt buộc)`}><input value={v[k] ?? ""} autoCapitalize="off" spellCheck={false} placeholder="Dán mã vào đây" onChange={(e) => setV({ ...v, [k]: e.target.value })} style={{ fontSize: 14 }} /></Lbl>)}
        <Primary native={native} text="Lưu" disabled={!dirty} loading={busy} onClick={() => void save()} />
      </details>
    </>
  );
}

// ───────── Chuyên mục ─────────
function CatsForm({ d, back, reload }: Ctx) {
  const { adm } = useApp();
  const { busy, run } = useRun();
  const [vi, setVi] = useState("");
  const [en, setEn] = useState("");
  const add = async () => {
    if (!vi.trim() || busy) return;
    if (await run(() => adm("settings", { form: { intent: "category", vi: vi.trim(), en: en.trim() } }), "Đã thêm chuyên mục")) { setVi(""); setEn(""); reload(); }
  };
  // slug chuyên mục chỉ dùng nội bộ, không hiển thị
  const native = useMainButton({ text: "Thêm chuyên mục", enabled: !!vi.trim(), loading: busy, onClick: () => void add(), visible: !!vi.trim() });
  return (
    <>
      <Css />
      <Head title="Chuyên mục" back={back} />
      <div className="list">
        {d.cats.map((c) => <div key={c.id} className="row"><span className="grow"><b>{c.name.vi}</b>{c.name.en && <small className="hint">{c.name.en}</small>}</span></div>)}
        {!d.cats.length && <p className="hint pad">Chưa có chuyên mục.</p>}
      </div>
      <h2>Thêm chuyên mục</h2>
      <div className="card">
        <Lbl label="Tên (tiếng Việt)"><input value={vi} placeholder="Ví dụ: Mẹo kinh doanh" onChange={(e) => setVi(e.target.value)} /></Lbl>
        <Lbl label="Tên tiếng Anh (không bắt buộc)"><input value={en} placeholder="Ví dụ: Business tips" onChange={(e) => setEn(e.target.value)} /></Lbl>
        <Primary native={native} text="Thêm chuyên mục" icon={<Plus size={16} />} disabled={!vi.trim()} loading={busy} onClick={() => void add()} />
      </div>
      <p className="hint small pad0">Chưa sửa hoặc xoá được chuyên mục.</p>
    </>
  );
}
