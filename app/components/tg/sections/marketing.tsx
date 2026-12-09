// Mini App: Email marketing (người đăng ký + chiến dịch) — theo app/routes/admin/newsletter.tsx
import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CalendarClock, ChevronRight, Eye, FileText, History, Mail, MailX, Plus, Search, Send, Trash2, Undo2, Users } from "lucide-react";
import { fmtDateTime } from "~/lib/time";
import { Empty, ErrorState, Head, Primary, QUICK_WHEN, Sheet, Sk, SkRows, confirmTg, haptic, useApp, useLoad, useMainButton, useWhen } from "../kit";

type SubStatus = "pending" | "active" | "unsubscribed" | "bounced" | "complained";
type Seg = "owner" | "gamer" | "all";
type Stats = { active: number; pending: number; unsub: number; owner: number; gamer: number; rate: number };
type Sub = { id: string; email: string; name: string | null; status: SubStatus; segments: string; source: string | null; confirmed_at: number | null; created_at: number };
type Camp = { id: string; name: string; segment: Seg; subject: string; preheader: string | null; body_md: string; post_id: string | null; status: string; scheduled_at: number | null; error?: string | null; sent?: number | null; bad?: number | null; created_at?: number; sent_at?: number | null };
type PostOpt = { id: string; title: string; slug: string; excerpt: string | null };
type EventRow = { id: string; type: string; detail: string | null; at: number };
type NL = { tab: string; subs: Sub[]; camps: Camp[]; editing: Camp | null; posts: PostOpt[]; stats: Stats; events: EventRow[]; ready: boolean; canWrite: boolean; myEmail: string };

const SUB_STATUS: Record<SubStatus, [string, string]> = {
  pending: ["Chờ xác nhận", "#e6a700"], active: ["Đang nhận", "#18a957"], unsubscribed: ["Đã huỷ", "var(--hint)"], bounced: ["Thư hỏng", "#e5484d"], complained: ["Báo rác", "#e5484d"],
};
const CAMP_STATUS: Record<string, [string, string]> = {
  draft: ["Bản nháp", "var(--hint)"], scheduled: ["Đã hẹn giờ", "#2f80ed"], sending: ["Đang gửi", "#e6a700"], sent: ["Đã gửi xong", "#18a957"], cancelled: ["Đã huỷ", "var(--hint)"], failed: ["Gửi lỗi", "#e5484d"],
};
const EVENT_LABEL: Record<string, string> = {
  subscribe: "Đăng ký", confirm: "Xác nhận email", unsubscribe: "Huỷ đăng ký", resubscribe: "Đăng ký lại", preferences: "Đổi chủ đề", bounce: "Thư hỏng", erase: "Xoá dữ liệu",
};
const SEG_LABEL: Record<string, string> = { owner: "Chủ quán", gamer: "Cộng đồng game", all: "Tất cả" };
const SITE = "https://baocuongutm.dev";
const segsOf = (s: string): string[] => { try { return (JSON.parse(s) as unknown[]).filter((x): x is string => typeof x === "string" && x in SEG_LABEL); } catch { return []; } };

const CSS = `
.nl-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:12px}
.nl-stat{background:var(--sec);border-radius:14px;padding:10px 12px;display:flex;flex-direction:column;gap:2px}.nl-stat b{font-size:20px;line-height:1.2}.nl-stat span{font-size:12px;color:var(--hint)}
.nl-warn{display:flex;gap:10px;align-items:flex-start;background:rgba(230,167,0,.15);border-radius:14px;padding:12px;font-size:13px;margin-bottom:12px}.nl-warn svg{flex:none;color:#e6a700;margin-top:1px}
.tga .nl-f{display:flex;flex-direction:column;align-items:stretch;gap:4px;font-size:13px;color:var(--hint)}
.nl-btns{display:flex;gap:8px;flex-wrap:wrap}.nl-btns>*{flex:1;min-width:130px}
.nl-ib{min-height:44px;padding:0 14px;border-radius:12px;background:var(--bg2);font-weight:600;color:var(--link);display:inline-flex;align-items:center;gap:6px;justify-content:center;flex:none}.nl-ib.red{color:var(--red)}.nl-ib:disabled{opacity:.45}
.tga .nl-body{font:13px/1.45 ui-monospace,Menlo,monospace;min-height:260px}
.nl-frame{width:100%;height:62dvh;border:1px solid var(--sep);border-radius:12px;background:#fff}
.nl-lock{background:var(--bg2);border-radius:12px;padding:10px 12px;font-size:13px}
`;

const NLC = (tab: string, extra: Record<string, string> = {}) => ({ tab, ...extra });

export function NewsletterSection({ close }: { close: () => void }) {
  const { adm } = useApp();
  const [tab, setTab] = useState<"subs" | "campaigns">("subs");
  const [st, setSt] = useState("");
  const [seg, setSeg] = useState("");
  const [qIn, setQIn] = useState("");
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState<string | null>(null);
  useEffect(() => { const h = setTimeout(() => setQ(qIn.trim()), 350); return () => clearTimeout(h); }, [qIn]);
  const fn = useCallback(() => adm<NL>("newsletter", { query: NLC(tab, tab === "subs" ? { st, seg, q } : {}) }), [adm, tab, st, seg, q]);
  const l = useLoad(fn);

  if (edit !== null) return <><style>{CSS}</style><Editor key={edit} id={edit} back={() => { setEdit(null); l.reload(); }} onOpen={(id) => setEdit(id)} /></>;
  const d = l.data?.data;
  const s = d?.stats;
  const cards: [string, string | number][] = s ? [["Đang nhận", s.active], ["Chờ xác nhận", s.pending], ["Đã huỷ", s.unsub], ["Chủ quán", s.owner], ["Cộng đồng game", s.gamer], ["Tỉ lệ huỷ", `${s.rate}%`]] : [];

  return (
    <>
      <style>{CSS}</style>
      <Head title="Email marketing" back={close} />
      {d && !d.ready && <ReadyWarn />}
      {s ? <div className="nl-stats">{cards.map(([t, v]) => <div key={t} className="nl-stat"><b>{v}</b><span>{t}</span></div>)}</div>
        : <div className="nl-stats">{Array.from({ length: 6 }, (_, i) => <Sk key={i} h={58} r={14} />)}</div>}
      <div className="seg">
        <button className={tab === "subs" ? "on" : ""} onClick={() => setTab("subs")}><Users size={16} /> Người đăng ký</button>
        <button className={tab === "campaigns" ? "on" : ""} onClick={() => setTab("campaigns")}><Mail size={16} /> Chiến dịch</button>
      </div>
      {tab === "subs" ? (
        <>
          <div className="search" style={{ marginBottom: 10 }}><Search size={16} className="hint" /><input value={qIn} onChange={(e) => setQIn(e.target.value)} placeholder="Tìm email hoặc tên…" enterKeyHint="search" aria-label="Tìm người đăng ký" /></div>
          <div className="chips tight">
            {([["", "Mọi trạng thái"], ...Object.entries(SUB_STATUS).map(([k, v]) => [k, v[0]])] as [string, string][]).map(([k, t]) => <button key={k} className={st === k ? "on" : ""} onClick={() => setSt(k)}>{t}</button>)}
          </div>
          <div className="chips">
            {([["", "Mọi chủ đề"], ["owner", "Chủ quán"], ["gamer", "Cộng đồng game"]] as const).map(([k, t]) => <button key={k} className={seg === k ? "on" : ""} onClick={() => setSeg(k)}>{t}</button>)}
          </div>
          {l.loading && !d ? <SkRows n={5} /> : l.error && !d ? <ErrorState text={l.error} retry={l.reload} />
            : d && (!d.subs.length ? <Empty icon={Users} text="Không tìm thấy ai." />
              : <>
                <div className="list">{d.subs.map((r) => <SubRow key={r.id} r={r} canWrite={d.canWrite} done={l.reload} />)}</div>
                {d.subs.length >= 200 && <p className="hint small pad0">Đang hiện 200 người mới nhất. Hãy dùng ô tìm.</p>}
              </>)}
        </>
      ) : (
        <>
          {d?.canWrite && <button className="btn" style={{ marginBottom: 12 }} onClick={() => setEdit("new")}><Plus size={16} /> Chiến dịch mới</button>}
          {l.loading && !d ? <SkRows n={4} /> : l.error && !d ? <ErrorState text={l.error} retry={l.reload} />
            : d && (!d.camps.length ? <Empty icon={Mail} text="Chưa có chiến dịch nào." />
              : <div className="list">{d.camps.map((c) => {
                const [lab, col] = CAMP_STATUS[c.status] ?? [c.status, "var(--hint)"];
                return (
                  <button key={c.id} className="row" onClick={() => { haptic("tap"); setEdit(c.id); }}>
                    <div className="grow">
                      <b className="clamp">{c.name}</b>
                      <small className="hint" style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.subject}</small>
                      <small style={{ flexWrap: "wrap" }}><i style={{ background: col }} />{lab} · {SEG_LABEL[c.segment] ?? c.segment} · Đã gửi {c.sent ?? 0}{c.bad ? ` · lỗi ${c.bad}` : ""}</small>
                      <small className="hint">{c.sent_at ? `Xong ${fmtDateTime(c.sent_at)}` : c.scheduled_at ? `Hẹn ${fmtDateTime(c.scheduled_at)}` : c.created_at ? `Tạo ${fmtDateTime(c.created_at)}` : ""}</small>
                      {c.status === "failed" && c.error && <small className="late">{c.error}</small>}
                    </div>
                    <ChevronRight size={18} className="hint" />
                  </button>
                );
              })}</div>)}
        </>
      )}
    </>
  );
}

function ReadyWarn() {
  return (
    <div className="nl-warn" role="alert">
      <AlertTriangle size={18} />
      <span>Chưa kết nối dịch vụ gửi thư. Nhờ người quản trị kỹ thuật cài giúp. Bạn vẫn soạn và xem trước được.</span>
    </div>
  );
}

// ───────── Người đăng ký ─────────
function SubRow({ r, canWrite, done }: { r: Sub; canWrite: boolean; done: () => void }) {
  const [open, setOpen] = useState(false);
  const [lab, col] = SUB_STATUS[r.status];
  return (
    <>
      <button className="row" onClick={() => { haptic("tap"); setOpen(true); }}>
        <div className="grow">
          <b style={{ overflow: "hidden", textOverflow: "ellipsis", wordBreak: "break-all" }}>{r.email}</b>
          <small style={{ flexWrap: "wrap" }}><i style={{ background: col }} />{lab}{r.name ? ` · ${r.name}` : ""}</small>
          <small className="hint">{segsOf(r.segments).map((g) => SEG_LABEL[g]).join(", ") || "Chưa chọn chủ đề"} · {fmtDateTime(r.created_at)}</small>
        </div>
        <ChevronRight size={18} className="hint" />
      </button>
      {open && <SubSheet r={r} canWrite={canWrite} close={() => setOpen(false)} done={() => { setOpen(false); done(); }} />}
    </>
  );
}

function SubSheet({ r, canWrite, close, done }: { r: Sub; canWrite: boolean; close: () => void; done: () => void }) {
  const { adm, say } = useApp();
  const [busy, setBusy] = useState(false);
  const [lab, col] = SUB_STATUS[r.status];
  const fn = useCallback(() => adm<NL>("newsletter", { query: { tab: "subs", events: r.id } }), [adm, r.id]);
  const ev = useLoad(fn);
  const events = ev.data?.data.events ?? [];
  const act = async (intent: "unsub" | "erase", msg: string) => {
    if (!(await confirmTg(msg))) return;
    setBusy(true);
    try { const x = await adm<{ message?: string }>("newsletter", { form: { intent, id: r.id } }); haptic("ok"); say(x.data.message ?? "Đã xong"); done(); }
    catch (e) { say((e as Error).message, "error", () => void act(intent, msg)); } finally { setBusy(false); }
  };
  return (
    <Sheet close={close}>
      <b style={{ fontSize: 17, wordBreak: "break-all" }}>{r.email}</b>
      <small className="hint"><i className="tag" style={{ background: col }} /> {lab}{r.name ? ` · ${r.name}` : ""}</small>
      <small className="hint">Nguồn: {r.source || "—"} · Đăng ký {fmtDateTime(r.created_at)}{r.confirmed_at ? ` · Xác nhận ${fmtDateTime(r.confirmed_at)}` : ""}</small>
      {canWrite && (
        <div className="nl-btns">
          {(r.status === "active" || r.status === "pending") && <button className="nl-ib" disabled={busy} onClick={() => void act("unsub", `Huỷ đăng ký ${r.email}? Người này sẽ không nhận thư nữa.`)}><MailX size={16} /> Huỷ đăng ký</button>}
          <button className="nl-ib red" disabled={busy} onClick={() => void act("erase", `Xoá toàn bộ dữ liệu của ${r.email}? Không thể hoàn tác.`)}><Trash2 size={16} /> Xoá dữ liệu</button>
        </div>
      )}
      <h2 style={{ margin: "8px 0 0" }}><History size={13} style={{ verticalAlign: -2 }} /> Lịch sử đăng ký</h2>
      {ev.loading && !ev.data ? <SkRows n={2} /> : ev.error && !ev.data ? <ErrorState text={ev.error} retry={ev.reload} />
        : !events.length ? <p className="hint small">Chưa có gì.</p>
          : <div className="list">{events.map((e) => (
            <div key={e.id} className="row block">
              <div className="inrow between"><b>{EVENT_LABEL[e.type] ?? e.type}</b><small className="hint nw">{fmtDateTime(e.at)}</small></div>
              {e.detail && <small className="hint" style={{ whiteSpace: "pre-wrap", wordBreak: "break-word", display: "block" }}>{e.detail}</small>}
            </div>
          ))}</div>}
    </Sheet>
  );
}

// ───────── Soạn / sửa chiến dịch ─────────
function Editor({ id, back, onOpen }: { id: string; back: () => void; onOpen: (id: string) => void }) {
  const { adm } = useApp();
  const fn = useCallback(() => adm<NL>("newsletter", { query: { tab: "campaigns", edit: id } }), [adm, id]);
  const l = useLoad(fn);
  const d = l.data?.data;
  return (
    <>
      <Head title={id === "new" ? "Chiến dịch mới" : "Chiến dịch"} back={back} />
      {l.loading && !d ? <div className="card"><Sk h={44} r={12} /><Sk h={44} r={12} /><Sk h={44} r={12} /><Sk h={200} r={12} /></div>
        : l.error && !d ? <ErrorState text={l.error} retry={l.reload} />
          : d && id !== "new" && !d.editing ? <Empty icon={FileText} text="Không tìm thấy chiến dịch." action="Quay lại" onAction={back} />
            : d && <EditorBody d={d} id={id} reload={l.reload} onOpen={onOpen} />}
    </>
  );
}

function EditorBody({ d, id, reload, onOpen }: { d: NL; id: string; reload: () => void; onOpen: (id: string) => void }) {
  const { adm, api, say } = useApp();
  const c = d.editing;
  const locked = !!c && c.status !== "draft" && c.status !== "failed";
  const ro = locked || !d.canWrite;
  const [name, setName] = useState(c?.name ?? "");
  const [segment, setSegment] = useState<Seg>(c?.segment ?? "all");
  const [subject, setSubject] = useState(c?.subject ?? "");
  const [pre, setPre] = useState(c?.preheader ?? "");
  const [body, setBody] = useState(c?.body_md ?? "");
  const [postId, setPostId] = useState(c?.post_id ?? "");
  const [when, setWhen] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ html: string; subject: string } | null>(null);
  const [postSheet, setPostSheet] = useState(false);
  const w = useWhen(when, api);
  const total = segment === "all" ? d.stats.active : segment === "owner" ? d.stats.owner : d.stats.gamer;
  const promo = subject.startsWith("[QC] ");
  const sheetOpen = postSheet || !!preview;

  const send = async (intent: string, extra: Record<string, string> = {}) => {
    setBusy(intent);
    try {
      const r = await adm<{ message?: string; id?: string; done?: boolean; preview?: string; subject?: string }>("newsletter", {
        form: { intent, ...(c ? { id: c.id } : {}), name, segment, subject, preheader: pre, body_md: body, post_id: postId, ...extra }, ms: 60000,
      });
      if (intent === "preview") { setPreview({ html: r.data.preview ?? "", subject: r.data.subject ?? subject }); return; }
      haptic("ok"); say(r.data.message ?? "Đã lưu");
      const nid = r.data.id ?? c?.id;
      if (!c && nid) onOpen(nid); else reload();
    } catch (e) { say((e as Error).message, "error"); } finally { setBusy(null); }
  };
  const need = () => {
    if (!name.trim()) { say("Hãy đặt tên chiến dịch", "error"); return false; }
    return true;
  };
  const save = () => { if (need()) void send("save"); };
  const now = async () => {
    if (!need()) return;
    if (await confirmTg(`Gửi ngay cho ${total} người đang nhận? Không thể thu hồi.`)) void send("now");
  };
  const unschedule = async () => {
    if (!c || !(await confirmTg("Huỷ hẹn giờ gửi? Chiến dịch sẽ về bản nháp."))) return;
    setBusy("cancel");
    try { const r = await adm<{ message?: string }>("newsletter", { form: { intent: "cancel", id: c.id } }); say(r.data.message ?? "Đã huỷ hẹn"); reload(); }
    catch (e) { say((e as Error).message, "error"); } finally { setBusy(null); }
  };
  const fromPost = (p: PostOpt) => {
    setPostId(p.id); setPostSheet(false);
    setSubject((promo ? "[QC] " : "") + p.title); setPre(p.excerpt ?? "");
    setBody(`Chào {name},\n\n${p.excerpt ?? p.title}\n\n[Đọc tiếp](${SITE}/blog/${p.slug})\n`);
    if (!name.trim()) setName(p.title.slice(0, 120));
  };
  const post = d.posts.find((p) => p.id === postId);
  const native = useMainButton({ text: "Lưu", loading: busy === "save", onClick: save, visible: !ro && !sheetOpen });
  const [stLab, stCol] = c ? CAMP_STATUS[c.status] ?? CAMP_STATUS.draft : CAMP_STATUS.draft;

  return (
    <>
      {!d.ready && <ReadyWarn />}
      {c && <p className="small" style={{ margin: "0 2px 10px" }}><i className="tag" style={{ background: stCol }} /> {stLab}{c.status === "scheduled" && c.scheduled_at ? ` · hẹn ${fmtDateTime(c.scheduled_at)}` : ""}{c.status === "sent" || c.status === "sending" ? ` · đã gửi ${c.sent ?? 0}${c.bad ? `, lỗi ${c.bad}` : ""}` : ""}</p>}
      {c?.status === "failed" && c.error && <div className="nl-warn"><AlertTriangle size={18} /><span>Lần gửi trước lỗi: {c.error}</span></div>}
      {locked && <div className="nl-lock" style={{ marginBottom: 12 }}>Chiến dịch {c!.status === "scheduled" ? "đã hẹn giờ" : c!.status === "sending" ? "đang gửi" : "đã xử lý xong"} nên không sửa được{c!.status === "scheduled" ? ". Hãy huỷ hẹn giờ để sửa." : "."}</div>}

      <div className="card">
        <label className="nl-f">Tên chiến dịch (chỉ mình bạn thấy)<input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} disabled={ro} placeholder="Ví dụ: Khuyến mãi tháng 12" /></label>
        <div className="nl-f">Gửi cho
          <div className="seg" style={{ marginBottom: 0 }}>
            {(["owner", "gamer", "all"] as const).map((k) => <button key={k} disabled={ro} className={segment === k ? "on" : ""} onClick={() => setSegment(k)} style={{ fontSize: 13, padding: "10px 4px" }}>{SEG_LABEL[k]}</button>)}
          </div>
          <span>Sẽ gửi tới <b style={{ color: "var(--tx)" }}>{total}</b> người đang nhận.</span>
        </div>
        {!ro && (
          <button className="nl-ib" style={{ justifyContent: "flex-start" }} onClick={() => setPostSheet(true)}>
            <FileText size={16} /> <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{post ? `Từ bài: ${post.title}` : "Lấy nội dung từ một bài viết (không bắt buộc)"}</span>
          </button>
        )}
        <label className="nl-f">Tiêu đề thư<input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={200} disabled={ro} placeholder="Ví dụ: Ưu đãi cuối năm cho bạn" /></label>
        <button type="button" className="row" role="switch" aria-checked={promo} disabled={ro} style={{ borderRadius: 12, background: "var(--bg2)" }}
          onClick={() => setSubject((v) => (promo ? v.replace(/^\[QC\]\s*/, "") : "[QC] " + v))}>
          <div className="grow"><b>Thư quảng cáo</b><small className="hint">Thêm chữ [QC] vào tiêu đề</small></div>
          <span className={`sw ${promo ? "on" : ""}`} />
        </button>
        <label className="nl-f">Nội dung thư
          <textarea className="nl-body" value={body} onChange={(e) => setBody(e.target.value)} rows={12} disabled={ro} spellCheck={false} placeholder="Chào {name}, ..." />
          <span>Gõ {"{name}"} để chèn tên người nhận.</span>
        </label>
        <details>
          <summary style={{ minHeight: 44, display: "flex", alignItems: "center", fontWeight: 600 }}>Nâng cao: dòng xem trước</summary>
          <label className="nl-f">Dòng xem trước trong hộp thư (không bắt buộc)<input value={pre} onChange={(e) => setPre(e.target.value)} maxLength={200} disabled={ro} placeholder="Ví dụ: Giảm 20% đến hết tháng" /></label>
        </details>
      </div>

      {d.canWrite && !locked && (
        <>
          <div className="nl-btns" style={{ marginBottom: 12 }}>
            <Primary native={native} text="Lưu" loading={busy === "save"} onClick={save} />
            <button className="nl-ib" disabled={!!busy} onClick={() => void send("preview")}>{busy === "preview" ? <span className="spin sm" /> : <Eye size={16} />} Xem trước</button>
            <button className="nl-ib" disabled={!!busy} onClick={() => void send("test")}>{busy === "test" ? <span className="spin sm" /> : <Send size={16} />} Gửi thử cho tôi</button>
          </div>
          <small className="hint" style={{ display: "block", margin: "-4px 2px 12px", wordBreak: "break-all" }}>Gửi thử tới {d.myEmail}</small>
          <h2>Gửi chiến dịch</h2>
          <div className="when">
            <input value={when} onChange={(e) => setWhen(e.target.value)} placeholder="Ví dụ: mai 8h, 15/12 9:00" disabled={!d.ready} aria-label="Hẹn giờ gửi" />
            <div className="chips tight">{QUICK_WHEN.map((q) => <button key={q} disabled={!d.ready} onClick={() => setWhen(q)}>{q}</button>)}</div>
            <small className={w.at && !w.repeat ? "ok" : w.repeat ? "late" : "hint"}>
              {w.at ? (w.repeat ? "Chiến dịch chỉ gửi một lần, không lặp." : `Sẽ gửi ${fmtDateTime(w.at)}`) : w.checking ? "Đang hiểu…" : "Gõ giờ gửi, ví dụ: mai 8h"}
            </small>
            <div className="nl-btns">
              <button className="nl-ib" disabled={!!busy || !d.ready || !w.at || !!w.repeat} onClick={() => { if (need()) void send("schedule", { when }); }}><CalendarClock size={16} /> Hẹn giờ</button>
              <button className="nl-ib" disabled={!!busy || !d.ready || total === 0} onClick={() => void now()} style={{ background: "var(--acc)", color: "var(--acctx)" }}><Send size={16} /> Gửi ngay ({total})</button>
            </div>
            {!d.ready && <small className="warn">Chưa kết nối dịch vụ gửi thư nên chưa gửi được.</small>}
          </div>
        </>
      )}
      {d.canWrite && c?.status === "scheduled" && (
        <button className="nl-ib red" style={{ width: "100%" }} disabled={busy === "cancel"} onClick={() => void unschedule()}><Undo2 size={16} /> Huỷ hẹn giờ</button>
      )}

      {preview && (
        <Sheet close={() => setPreview(null)}>
          <b style={{ fontSize: 17 }}>Xem trước thư</b>
          <small className="hint">Người nhận mẫu “Bạn” · Tiêu đề: {preview.subject}</small>
          <iframe title="Xem trước thư" sandbox="" srcDoc={preview.html} className="nl-frame" />
        </Sheet>
      )}
      {postSheet && <PostSheet posts={d.posts} current={postId} close={() => setPostSheet(false)} pick={fromPost} clear={() => { setPostId(""); setPostSheet(false); }} />}
    </>
  );
}

function PostSheet({ posts, current, close, pick, clear }: { posts: PostOpt[]; current: string; close: () => void; pick: (p: PostOpt) => void; clear: () => void }) {
  const [q, setQ] = useState("");
  const f = posts.filter((p) => p.title.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <Sheet close={close}>
      <b style={{ fontSize: 17 }}>Chọn bài đã đăng</b>
      <div className="search"><Search size={16} className="hint" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm bài…" aria-label="Tìm bài" /></div>
      {current && <button className="ghost danger" onClick={clear}><Trash2 size={16} /> Không dùng bài</button>}
      {!f.length ? <Empty icon={FileText} text={posts.length ? "Không tìm thấy bài." : "Chưa có bài đã đăng."} />
        : <div className="list">{f.map((p) => (
          <button key={p.id} className="row" onClick={() => pick(p)}><div className="grow"><b className="clamp">{p.title}</b></div><span className={`radio ${p.id === current ? "on" : ""}`} /></button>
        ))}</div>}
    </Sheet>
  );
}
