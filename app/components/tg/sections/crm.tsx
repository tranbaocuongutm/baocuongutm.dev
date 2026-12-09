// Khách hàng (CRM): danh sách, chi tiết, sửa, giai đoạn, hoạt động, deal, email, AI.
// Màn chi tiết (ContactDetail) dùng chung với tab "Hộp thư".
import { useCallback, useEffect, useRef, useState } from "react";
import { Briefcase, Check, ChevronRight, Mail, Pencil, Phone, Plus, Search, Send, Sparkles, Trash2, Users } from "lucide-react";
import { fmtDateTime } from "~/lib/time";
import { type Adm, Empty, ErrorState, Head, Primary, Sheet, SkRows, confirmTg, haptic, useApp, useLoad, useMainButton } from "../kit";

export const STAGES: Record<string, string> = { lead: "Tiềm năng", contacted: "Đã liên hệ", qualified: "Quan tâm thật", customer: "Khách hàng", churned: "Đã rời" };
const DEAL_STAGES: Record<string, string> = { new: "Mới", proposal: "Báo giá", negotiation: "Thương lượng", won: "Thắng", lost: "Thua" };
const KINDS: Record<string, string> = { note: "Ghi chú", call: "Gọi điện", email: "Email", meeting: "Gặp mặt", task: "Việc cần làm" };
const SOURCES = ["manual", "website", "email", "zalo", "facebook", "tiktok", "referral", "walk-in"];
const SOURCE_LABEL: Record<string, string> = { manual: "Nhập tay", website: "Website", email: "Email", zalo: "Zalo", facebook: "Facebook", tiktok: "TikTok", referral: "Được giới thiệu", "walk-in": "Khách ghé quán" };

export type CrmRow = { id: string; name: string; email: string | null; phone: string | null; company: string | null; stage: string; source: string; updated_at: number; owner: string | null; open_value: number };
type CrmList = { contacts: CrmRow[]; canWrite: boolean };
type Contact = { id: string; name: string; email: string | null; phone: string | null; company: string | null; source: string; stage: string; tags: string[]; owner_id: string | null; notes: string | null; ai_summary: string | null; created_at: number; updated_at: number };
type Deal = { id: string; title: string; value: number; stage: string; expected_close: number | null };
type Act = { id: string; kind: string; content: string; due_at: number | null; done: number; created_at: number; user: string | null };
type MailMsg = { id: string; direction: string; subject: string; text_body: string; status: string; created_at: number };
type Detail = { c: Contact; deals: Deal[]; acts: Act[]; users: { id: string; name: string }[]; mails: MailMsg[]; emailOn: boolean; canWrite: boolean; canAi: boolean };

const vnd = (n: number) => `${Math.round(n).toLocaleString("vi-VN")} ₫`;

/** adm có danh tính ổn định → dùng an toàn trong deps của useCallback/useLoad */
export function useStableAdm(): Adm {
  const { adm } = useApp();
  const r = useRef(adm);
  r.current = adm;
  return useCallback(((route, opts) => r.current(route, opts)) as Adm, []);
}

export const PX_CSS = `
.px-f{display:flex;flex-direction:column;gap:4px}.px-f>span{font-size:12px;color:var(--hint);margin-left:2px}
.px-ib{width:44px;height:44px;display:grid;place-items:center;border-radius:50%;background:var(--sec);flex:none;color:var(--acc)}
.px-kv{display:flex;justify-content:space-between;align-items:center;gap:10px;min-height:48px;padding:6px 14px;border-bottom:1px solid var(--sep);width:100%}.px-kv:last-child{border-bottom:0}
.px-kv>span:first-child{color:var(--hint);font-size:13px;flex:none}.px-kv>b,.px-kv>span:last-child{font-weight:600;text-align:right;min-width:0;overflow-wrap:anywhere}
.px-st{font-size:11px;font-weight:600;padding:2px 8px;border-radius:999px;background:var(--bg2);color:var(--acc);white-space:nowrap;flex:none}
.px-pre{white-space:pre-wrap;overflow-wrap:anywhere;margin:0}
.px-row{display:flex;gap:10px;align-items:center;width:100%;min-height:64px;padding:10px 14px;border-bottom:1px solid var(--sep);text-align:left}.px-row:last-child{border-bottom:0}
.px-opt{display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;min-height:48px;padding:8px 14px;border-bottom:1px solid var(--sep)}.px-opt:last-child{border-bottom:0}
.px-top{display:flex;gap:12px;align-items:center}.px-top .avatar{width:48px;height:48px;font-size:20px}
.px-bubble{background:var(--bg2);border-radius:12px;padding:10px 12px;display:flex;flex-direction:column;gap:3px}.px-bubble.out{background:color-mix(in srgb,var(--acc) 14%,var(--bg2))}
.px-sub{display:flex;justify-content:space-between;align-items:center;margin:20px 6px 8px}.px-sub h2{margin:0!important}.px-sub button{color:var(--link);font-weight:600;min-height:44px;padding:0 4px;display:inline-flex;align-items:center;gap:4px}
.px-bar{position:sticky;bottom:8px;z-index:5;display:flex;gap:8px;background:var(--bg);border:1px solid var(--sep);border-radius:14px;padding:8px;box-shadow:0 4px 16px rgba(0,0,0,.15);margin-top:10px}
.px-bar .ghost{min-width:0;padding:10px 6px;font-size:13px}
.px-danger{color:var(--red)!important}
.px-ghost-a{text-decoration:none;color:var(--link)}
`;

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="px-f"><span>{label}</span>{children}</label>;
}

/** Bottom sheet chọn một mục; > 5 mục thì có ô tìm */
export function PickSheet({ title, options, value, onPick, close }: { title: string; options: { value: string; label: string; sub?: string }[]; value: string; onPick: (v: string) => void; close: () => void }) {
  const [q, setQ] = useState("");
  const list = q.trim() ? options.filter((o) => `${o.label} ${o.sub ?? ""}`.toLowerCase().includes(q.trim().toLowerCase())) : options;
  return (
    <Sheet close={close}>
      <h3>{title}</h3>
      {options.length > 5 && <div className="search"><Search size={16} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm…" aria-label="Tìm trong danh sách" /></div>}
      <div className="list">
        {list.map((o) => (
          <button key={o.value} className="px-opt" onClick={() => { haptic("tap"); onPick(o.value); }}>
            <span className="grow"><b>{o.label}</b>{o.sub && <small className="hint">{o.sub}</small>}</span>
            {o.value === value && <Check size={18} className="accent" />}
          </button>
        ))}
        {!list.length && <p className="hint pad">Không có kết quả.</p>}
      </div>
    </Sheet>
  );
}

// ───────── Danh sách ─────────
export function CrmSection({ close }: { close: () => void }) {
  const adm = useStableAdm();
  const [view, setView] = useState<string | null>(() => {
    // Nơi khác có thể mở thẳng một khách: sessionStorage["tg.crm.open"] = id
    try { const v = sessionStorage.getItem("tg.crm.open"); return v && /^[\w.-]{1,80}$/.test(v) ? v : null; } catch { return null; }
  });
  useEffect(() => { try { sessionStorage.removeItem("tg.crm.open"); } catch { /* bỏ qua */ } }, []);
  const [q, setQ] = useState("");
  const [dq, setDq] = useState("");
  const [stage, setStage] = useState("");
  const [adding, setAdding] = useState(false);
  useEffect(() => { const t = setTimeout(() => setDq(q.trim()), 300); return () => clearTimeout(t); }, [q]);
  const fn = useCallback(() => adm<CrmList>("crm", { query: { q: dq, stage } }).then((r) => r.data), [adm, dq, stage]);
  const l = useLoad(fn);

  if (view) return <ContactDetail id={view} onBack={() => setView(null)} />;
  const items = l.data?.contacts;
  return (
    <>
      <style>{PX_CSS}</style>
      <Head title="Khách hàng" back={close} right={l.data?.canWrite ? <button className="px-ib" onClick={() => setAdding(true)} title="Thêm khách" aria-label="Thêm khách"><Plus size={22} /></button> : undefined} />
      <div className="search" style={{ marginBottom: 10 }}><Search size={16} /><input type="search" enterKeyHint="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm tên, email, số điện thoại…" aria-label="Tìm khách" /></div>
      <div className="chips tight" style={{ paddingBottom: 12 }}>
        {[["", "Tất cả"], ...Object.entries(STAGES)].map(([k, v]) => <button key={k} className={stage === k ? "on" : ""} onClick={() => { haptic("tap"); setStage(k); }}>{v}</button>)}
      </div>
      {l.loading && !items ? <SkRows n={6} /> : l.error && !items ? <ErrorState text={l.error} retry={l.reload} /> : items && (
        !items.length ? <Empty icon={Users} text={dq || stage ? "Không tìm thấy khách nào." : "Chưa có khách nào. Khách nhắn qua website sẽ hiện ở đây."} action={l.data?.canWrite && !dq && !stage ? "Thêm khách" : undefined} onAction={() => setAdding(true)} /> : (
          <div className={`list ${l.loading ? "dim" : ""}`}>
            {items.map((c) => <ContactRow key={c.id} c={c} onClick={() => setView(c.id)} />)}
          </div>
        )
      )}
      {adding && <AddSheet adm={adm} close={() => setAdding(false)} done={(id) => { setAdding(false); if (id) setView(id); else l.reload(); }} />}
    </>
  );
}

export function ContactRow({ c, onClick }: { c: CrmRow; onClick: () => void }) {
  return (
    <button className="px-row" onClick={() => { haptic("tap"); onClick(); }}>
      <span className="avatar">{(c.name.trim()[0] ?? "?").toUpperCase()}</span>
      <span className="grow">
        <b className="clamp" style={{ wordBreak: "break-word" }}>{c.name}</b>
        <small className="hint" style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{[c.company, c.phone, c.email].filter(Boolean).join(" · ") || "Chưa có thông tin liên lạc"}</small>
        <small className="hint" style={{ flexWrap: "wrap" }}>{fmtDateTime(c.updated_at)}{c.open_value ? ` · Cơ hội ${vnd(c.open_value)}` : ""}</small>
        <span className="px-st" style={{ alignSelf: "flex-start", marginTop: 2 }}>{STAGES[c.stage] ?? c.stage}</span>
      </span>
      <ChevronRight size={16} className="hint" />
    </button>
  );
}

function AddSheet({ adm, close, done }: { adm: Adm; close: () => void; done: (id: string | null) => void }) {
  const { say } = useApp();
  const [f, setF] = useState({ name: "", email: "", phone: "", company: "", source: "manual" });
  const [pick, setPick] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((p) => ({ ...p, [k]: e.target.value }));
  const save = async (): Promise<void> => {
    if (!f.name.trim() || busy) return;
    setBusy(true);
    try {
      const r = await adm("crm", { form: { intent: "create", ...f } });
      haptic("ok"); say("Đã thêm khách");
      done(r.redirect?.split("/").filter(Boolean).pop() ?? null);
    } catch (e) { say((e as Error).message, "error", () => void save()); }
    finally { setBusy(false); }
  };
  const native = useMainButton({ text: "Tạo khách", enabled: !!f.name.trim(), loading: busy, onClick: () => void save() });
  return (
    <Sheet close={close}>
      <h3>Khách mới</h3>
      <Field label="Tên"><input value={f.name} onChange={set("name")} autoComplete="off" placeholder="Ví dụ: Nguyễn Văn Lan" /></Field>
      <Field label="Số điện thoại (không bắt buộc)"><input value={f.phone} onChange={set("phone")} type="tel" inputMode="tel" placeholder="Ví dụ: 0901234567" /></Field>
      <Field label="Email (không bắt buộc)"><input value={f.email} onChange={set("email")} type="email" inputMode="email" autoCapitalize="none" placeholder="Ví dụ: lan@gmail.com" /></Field>
      <Field label="Công ty / quán (không bắt buộc)"><input value={f.company} onChange={set("company")} placeholder="Ví dụ: Quán Cà Phê Nhà" /></Field>
      <div className="px-f"><span>Nguồn</span><div className="list"><button className="px-opt" onClick={() => setPick(true)}><b>{SOURCE_LABEL[f.source] ?? f.source}</b><ChevronRight size={16} className="hint" /></button></div></div>
      <Primary native={native} text="Tạo khách" icon={<Plus size={16} />} disabled={!f.name.trim()} loading={busy} onClick={() => void save()} />
      {pick && <PickSheet title="Nguồn khách" value={f.source} options={SOURCES.map((s) => ({ value: s, label: SOURCE_LABEL[s] ?? s }))} onPick={(v) => { setF((p) => ({ ...p, source: v })); setPick(false); }} close={() => setPick(false)} />}
    </Sheet>
  );
}

// ───────── Chi tiết ─────────
type SheetKey = null | "stage" | "owner" | "edit" | "email" | "activity" | "deal";

export function ContactDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const adm = useStableAdm();
  const { say } = useApp();
  const fn = useCallback(() => adm<Detail>("contact", { params: { id } }).then((r) => r.data), [adm, id]);
  const l = useLoad(fn);
  const [sheet, setSheet] = useState<SheetKey>(null);
  const [dealSheet, setDealSheet] = useState<Deal | null>(null);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState("");
  const [ai, setAi] = useState<"" | "sum" | "reply">("");

  const act = async (form: Record<string, string>, ok?: string, route = "contact"): Promise<boolean> => {
    setBusy(true);
    try {
      await adm(route, route === "contact" ? { params: { id }, form } : { form });
      haptic("ok"); if (ok) say(ok);
      l.reload();
      return true;
    } catch (e) { say((e as Error).message, "error", () => void act(form, ok, route)); return false; }
    finally { setBusy(false); }
  };

  if (l.loading && !l.data) return <><style>{PX_CSS}</style><Head title="Khách hàng" back={onBack} /><SkRows n={5} /></>;
  if (!l.data) return <><style>{PX_CSS}</style><Head title="Khách hàng" back={onBack} /><ErrorState text={l.error ?? "Không mở được thông tin khách"} retry={l.reload} /></>;
  const { c, deals, acts, users, mails, emailOn, canWrite, canAi } = l.data;
  const owner = users.find((u) => u.id === c.owner_id)?.name;
  const full = (p: Record<string, string>): Record<string, string> => ({ intent: "update", name: c.name, email: c.email ?? "", phone: c.phone ?? "", company: c.company ?? "", source: c.source, stage: c.stage, tags: c.tags.join(", "), owner_id: c.owner_id ?? "", notes: c.notes ?? "", ...p });
  const history = () => [
    `Tên: ${c.name}${c.company ? ` (${c.company})` : ""}; nguồn: ${c.source}; giai đoạn: ${c.stage}`,
    c.notes ? `Ghi chú: ${c.notes}` : "",
    `Deal: ${deals.map((d) => `${d.title} ${vnd(d.value)} [${d.stage}]`).join("; ") || "chưa có"}`,
    "Lịch sử:", ...acts.slice(0, 20).map((a) => `- ${fmtDateTime(a.created_at)} [${a.kind}] ${a.content}`),
  ].filter(Boolean).join("\n");
  const runAi = async (task: "crm_summary" | "crm_reply"): Promise<void> => {
    setAi(task === "crm_summary" ? "sum" : "reply");
    try {
      const r = await adm<{ text: string }>("ai", { params: { task }, json: task === "crm_reply" ? { lang: "vi", text: history() } : { text: history() }, ms: 90000 });
      const text = r.data?.text ?? "";
      if (task === "crm_summary") { if (canWrite && text) await act({ intent: "ai-summary", summary: text }, "Đã lưu tóm tắt"); }
      else { setDraft(text); setSheet("email"); }
    } catch (e) { say((e as Error).message, "error", () => void runAi(task)); }
    finally { setAi(""); }
  };
  const remove = async (): Promise<void> => {
    if (!(await confirmTg(`Xoá khách “${c.name}” và toàn bộ lịch sử?`))) return;
    if (await act({ intent: "delete" }, "Đã xoá khách")) onBack();
  };
  const lastIn = mails.find((m) => m.direction === "in");
  const canMail = emailOn && canWrite && !!c.email;

  return (
    <>
      <style>{PX_CSS}</style>
      <Head title={c.name} back={onBack} right={canWrite ? <button className="px-ib" onClick={() => setSheet("edit")} title="Sửa thông tin" aria-label="Sửa thông tin"><Pencil size={20} /></button> : undefined} />
      <div className="card">
        <div className="px-top">
          <span className="avatar">{(c.name.trim()[0] ?? "?").toUpperCase()}</span>
          <div className="grow"><b style={{ fontSize: 17 }}>{c.name}</b>{c.company && <small className="hint">{c.company}</small>}</div>
        </div>
        <div className="actions">
          {c.phone && <a className="ghost px-ghost-a" href={`tel:${c.phone}`}><Phone size={16} /> Gọi</a>}
          {c.email && <a className="ghost px-ghost-a" href={`mailto:${c.email}`}><Mail size={16} /> Mở email</a>}
          {canMail && <button className="ghost" onClick={() => { setDraft(""); setSheet("email"); }}><Send size={16} /> Soạn thư</button>}
        </div>
      </div>
      <div className="list">
        <button className="px-kv" disabled={!canWrite} onClick={() => setSheet("stage")}><span>Tình trạng</span><span className="inrow nowrap"><span className="px-st">{STAGES[c.stage] ?? c.stage}</span>{canWrite && <ChevronRight size={16} className="hint" />}</span></button>
        <button className="px-kv" disabled={!canWrite} onClick={() => setSheet("owner")}><span>Phụ trách</span><span className="inrow nowrap"><b>{owner ?? "Chưa giao"}</b>{canWrite && <ChevronRight size={16} className="hint" />}</span></button>
        <div className="px-kv"><span>Điện thoại</span><b>{c.phone ?? "—"}</b></div>
        <div className="px-kv"><span>Email</span><b>{c.email ?? "—"}</b></div>
        <div className="px-kv"><span>Nguồn</span><b>{SOURCE_LABEL[c.source] ?? c.source}</b></div>
        {c.tags.length > 0 && <div className="px-kv"><span>Từ khoá</span><b>{c.tags.join(", ")}</b></div>}
        <div className="px-kv"><span>Ngày tạo</span><span className="small">{fmtDateTime(c.created_at)}</span></div>
        <div className="px-kv"><span>Sửa lần cuối</span><span className="small">{fmtDateTime(c.updated_at)}</span></div>
      </div>
      {c.notes && <><h2>Ghi chú</h2><div className="card"><p className="px-pre">{c.notes}</p></div></>}

      {canAi && (
        <>
          <h2>AI cho khách này</h2>
          <div className="card">
            {c.ai_summary ? <p className="px-pre small">{c.ai_summary}</p> : <small className="hint">Chưa có tóm tắt.</small>}
            <div className="actions">
              <button className="ghost" disabled={!!ai || busy} onClick={() => void runAi("crm_summary")}>{ai === "sum" ? <span className="spin sm" /> : <Sparkles size={16} />} Tóm tắt khách</button>
              {canMail && <button className="ghost" disabled={!!ai} onClick={() => void runAi("crm_reply")}>{ai === "reply" ? <span className="spin sm" /> : <Sparkles size={16} />} Soạn trả lời</button>}
            </div>
            {ai && <small className="hint">AI đang viết…</small>}
          </div>
        </>
      )}

      <div className="px-sub"><h2>Cơ hội bán hàng ({deals.length})</h2>{canWrite && <button onClick={() => setSheet("deal")}><Plus size={14} /> Thêm</button>}</div>
      {deals.length ? (
        <div className="list">
          {deals.map((d) => (
            <button key={d.id} className="px-row" disabled={!canWrite} onClick={() => setDealSheet(d)}>
              <Briefcase size={18} className="accent" />
              <span className="grow"><b className="clamp" style={{ wordBreak: "break-word" }}>{d.title}</b><small className="hint">{vnd(d.value)}</small><span className="px-st" style={{ alignSelf: "flex-start", marginTop: 2 }}>{DEAL_STAGES[d.stage] ?? d.stage}</span></span>
            </button>
          ))}
        </div>
      ) : <p className="hint pad0">Chưa có cơ hội nào.</p>}

      {emailOn && mails.length > 0 && (
        <>
          <h2>Thư qua lại</h2>
          <div className="card">
            {mails.map((m) => (
              <div key={m.id} className={`px-bubble ${m.direction === "out" ? "out" : ""}`}>
                <small className="hint">{m.direction === "in" ? "Khách gửi" : "Đã gửi"}{m.status === "failed" ? " · lỗi" : ""} · {fmtDateTime(m.created_at)}</small>
                <b>{m.subject}</b>
                <p className="px-pre small clamp3">{m.text_body}</p>
              </div>
            ))}
          </div>
        </>
      )}

      <div className="px-sub"><h2>Lịch sử chăm sóc ({acts.length})</h2>{canWrite && <button onClick={() => setSheet("activity")}><Plus size={14} /> Thêm</button>}</div>
      {acts.length ? (
        <div className="list">
          {acts.map((a) => (
            <div key={a.id} className="px-row" style={{ alignItems: "flex-start" }}>
              <div className="grow">
                <span className="inrow nowrap"><span className="px-st">{KINDS[a.kind] ?? a.kind}</span><small className="hint">{fmtDateTime(a.created_at)}{a.user ? ` · ${a.user}` : ""}</small></span>
                <p className="px-pre small" style={{ margin: "4px 0 0" }}>{a.content}</p>
                {a.due_at && <small className={!a.done && a.due_at < Date.now() / 1000 ? "late" : "hint"}>Hạn: {fmtDateTime(a.due_at)}</small>}
              </div>
              {a.kind === "task" && canWrite && (
                <button className="task" title={a.done ? "Mở lại việc" : "Đánh dấu xong"} aria-label={a.done ? "Mở lại việc" : "Đánh dấu xong"} disabled={busy} onClick={() => void act({ intent: "toggle-task", aid: a.id })} style={{ width: 44, height: 44, display: "grid", placeItems: "center" }}>
                  <span className={`check ${a.done ? "on" : ""}`}>{a.done ? <Check size={14} /> : null}</span>
                </button>
              )}
            </div>
          ))}
        </div>
      ) : <p className="hint pad0">Chưa có ghi nhận nào.</p>}

      {canWrite && <button className="ghost px-danger" style={{ marginTop: 20, width: "100%" }} onClick={() => void remove()}><Trash2 size={16} /> Xoá khách</button>}

      {sheet === "stage" && <PickSheet title="Tình trạng khách" value={c.stage} options={Object.entries(STAGES).map(([value, label]) => ({ value, label }))} close={() => setSheet(null)} onPick={(v) => { setSheet(null); if (v !== c.stage) void act(full({ stage: v }), "Đã đổi tình trạng"); }} />}
      {sheet === "owner" && <PickSheet title="Người phụ trách" value={c.owner_id ?? ""} options={[{ value: "", label: "Chưa giao" }, ...users.map((u) => ({ value: u.id, label: u.name }))]} close={() => setSheet(null)} onPick={(v) => { setSheet(null); if (v !== (c.owner_id ?? "")) void act(full({ owner_id: v }), "Đã đổi người phụ trách"); }} />}
      {dealSheet && <PickSheet title={`Cơ hội: ${dealSheet.title}`} value={dealSheet.stage} options={Object.entries(DEAL_STAGES).map(([value, label]) => ({ value, label }))} close={() => setDealSheet(null)} onPick={(v) => { const d = dealSheet; setDealSheet(null); if (v !== d.stage) void act({ intent: "deal-stage", id: d.id, stage: v }, "Đã đổi tình trạng", "crm"); }} />}
      {sheet === "edit" && <EditSheet c={c} busy={busy} close={() => setSheet(null)} save={async (p) => { if (await act(full(p), "Đã lưu")) setSheet(null); }} />}
      {sheet === "activity" && <ActivitySheet busy={busy} close={() => setSheet(null)} save={async (p) => { if (await act({ intent: "activity", ...p }, "Đã thêm ghi nhận")) setSheet(null); }} />}
      {sheet === "deal" && <DealSheet busy={busy} close={() => setSheet(null)} save={async (p) => { if (await act({ intent: "deal", ...p }, "Đã thêm cơ hội")) setSheet(null); }} />}
      {sheet === "email" && <EmailSheet to={c.email ?? ""} subject0={lastIn ? (lastIn.subject.startsWith("Re:") ? lastIn.subject : `Re: ${lastIn.subject}`) : ""} text0={draft} busy={busy} close={() => setSheet(null)} send={async (p) => { if (await act({ intent: "send-email", ...p }, "Đã gửi email")) setSheet(null); }} />}
    </>
  );
}

function EditSheet({ c, busy, close, save }: { c: Contact; busy: boolean; close: () => void; save: (p: Record<string, string>) => Promise<void> }) {
  const [f, setF] = useState({ name: c.name, company: c.company ?? "", phone: c.phone ?? "", email: c.email ?? "", source: c.source, tags: c.tags.join(", "), notes: c.notes ?? "" });
  const [pick, setPick] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((p) => ({ ...p, [k]: e.target.value }));
  const go = () => { if (f.name.trim() && !busy) void save(f); };
  const native = useMainButton({ text: "Lưu", enabled: !!f.name.trim(), loading: busy, onClick: go });
  return (
    <Sheet close={close}>
      <h3>Sửa thông tin</h3>
      <Field label="Tên"><input value={f.name} onChange={set("name")} /></Field>
      <Field label="Công ty / quán"><input value={f.company} onChange={set("company")} /></Field>
      <Field label="Điện thoại"><input value={f.phone} onChange={set("phone")} type="tel" inputMode="tel" /></Field>
      <Field label="Email"><input value={f.email} onChange={set("email")} type="email" inputMode="email" autoCapitalize="none" /></Field>
      <div className="px-f"><span>Nguồn</span><div className="list"><button className="px-opt" onClick={() => setPick(true)}><b>{SOURCE_LABEL[f.source] ?? f.source}</b><ChevronRight size={16} className="hint" /></button></div></div>
      <Field label="Từ khoá (cách nhau dấu phẩy, không bắt buộc)"><input value={f.tags} onChange={set("tags")} placeholder="Ví dụ: khách quen, quận 1" /></Field>
      <Field label="Ghi chú (không bắt buộc)"><textarea rows={4} value={f.notes} onChange={set("notes")} /></Field>
      <Primary native={native} text="Lưu" icon={<Check size={16} />} disabled={!f.name.trim()} loading={busy} onClick={go} />
      {pick && <PickSheet title="Nguồn khách" value={f.source} options={[...new Set([f.source, ...SOURCES])].map((s) => ({ value: s, label: SOURCE_LABEL[s] ?? s }))} onPick={(v) => { setF((p) => ({ ...p, source: v })); setPick(false); }} close={() => setPick(false)} />}
    </Sheet>
  );
}

function ActivitySheet({ busy, close, save }: { busy: boolean; close: () => void; save: (p: Record<string, string>) => Promise<void> }) {
  const [kind, setKind] = useState("note");
  const [content, setContent] = useState("");
  const [due, setDue] = useState("");
  const go = () => { if (content.trim() && !busy) void save({ kind, content: content.trim(), due_at: kind === "task" ? due.trim() : "" }); };
  const native = useMainButton({ text: "Thêm ghi nhận", enabled: !!content.trim(), loading: busy, onClick: go });
  return (
    <Sheet close={close}>
      <h3>Thêm ghi nhận</h3>
      <div className="chips tight">{Object.entries(KINDS).map(([k, v]) => <button key={k} className={kind === k ? "on" : ""} onClick={() => setKind(k)}>{v}</button>)}</div>
      <Field label="Nội dung"><textarea rows={4} value={content} onChange={(e) => setContent(e.target.value)} /></Field>
      {kind === "task" && <Field label="Hạn (không bắt buộc)"><input value={due} onChange={(e) => setDue(e.target.value)} placeholder="Ví dụ: 25/12/2026 09:00" inputMode="numeric" /></Field>}
      <Primary native={native} text="Thêm ghi nhận" icon={<Plus size={16} />} disabled={!content.trim()} loading={busy} onClick={go} />
    </Sheet>
  );
}

function DealSheet({ busy, close, save }: { busy: boolean; close: () => void; save: (p: Record<string, string>) => Promise<void> }) {
  const [title, setTitle] = useState("");
  const [value, setValue] = useState("");
  const go = () => { if (title.trim() && !busy) void save({ title: title.trim(), value }); };
  const native = useMainButton({ text: "Thêm cơ hội", enabled: !!title.trim(), loading: busy, onClick: go });
  return (
    <Sheet close={close}>
      <h3>Thêm cơ hội bán hàng</h3>
      <Field label="Tên"><input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ví dụ: Xe cà phê mang đi" /></Field>
      <Field label="Giá trị (đồng)"><input value={value} onChange={(e) => setValue(e.target.value)} inputMode="numeric" placeholder="Ví dụ: 5000000" /></Field>
      <Primary native={native} text="Thêm cơ hội" icon={<Plus size={16} />} disabled={!title.trim()} loading={busy} onClick={go} />
    </Sheet>
  );
}

function EmailSheet({ to, subject0, text0, busy, close, send }: { to: string; subject0: string; text0: string; busy: boolean; close: () => void; send: (p: Record<string, string>) => Promise<void> }) {
  const [subject, setSubject] = useState(subject0);
  const [text, setText] = useState(text0);
  const ok = !!subject.trim() && !!text.trim();
  const go = () => { if (ok && !busy) void send({ subject: subject.trim(), text: text.trim() }); };
  const native = useMainButton({ text: "Gửi email", enabled: ok, loading: busy, onClick: go });
  return (
    <Sheet close={close}>
      <h3>Gửi email</h3>
      <small className="hint">Tới {to}</small>
      <Field label="Tiêu đề"><input value={subject} onChange={(e) => setSubject(e.target.value)} /></Field>
      <Field label="Nội dung"><textarea rows={8} value={text} onChange={(e) => setText(e.target.value)} /></Field>
      <Primary native={native} text="Gửi email" icon={<Send size={16} />} disabled={!ok} loading={busy} onClick={go} />
    </Sheet>
  );
}
