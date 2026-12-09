import { useCallback, useState } from "react";
import { Brain, Check, ChevronRight, Image as ImageIcon, Info, MessageSquare, Mic, Search, Send } from "lucide-react";
import { fmtDateTime } from "~/lib/time";
import { Head, type AiKey, type AiModel, type Auto, ErrorState, SITE_TAG, type Settings, Sheet, Sk, SkRows, haptic, useApp, useLoad } from "../kit";

export const ctxBadge = (n: number) => (n >= 1_000_000 ? "1M token" : n > 0 ? `${Math.round(n / 1000)}K` : "");
export const AI_ROWS: [AiKey, string, typeof Brain][] = [["model", "Viết & trò chuyện", MessageSquare], ["visionModel", "Đọc ảnh", ImageIcon], ["asrModel", "Nghe ghi âm", Mic]];

export function SettingsView({ close }: { close?: () => void }) {
  const { api } = useApp();
  const fn = useCallback(() => api<Settings>("settings"), [api]);
  const s = useLoad(fn);
  return (
    <>
      <Head title="Bot & AI" back={close} />
      <AutoSection />
      {s.loading && !s.data ? (
        <>
          <h2>Mô hình AI</h2><SkRows n={3} />
          <h2>Tin nhắn người lạ</h2><div className="card"><Sk h={44} r={12} /><Sk h={90} r={12} /><Sk h={40} r={12} /></div>
        </>
      ) : s.error && !s.data ? <ErrorState text={s.error} retry={s.reload} /> : s.data && <SettingsBody data={s.data} patch={s.patch} />}
    </>
  );
}

export function AutoSection() {
  const { api, say, boot, setBoot, owner } = useApp();
  const rows: [keyof Auto, string, string][] = [
    ["translate", "Dịch sang tiếng Anh", "Bài đã đăng chưa có bản EN → AI dịch kèm SEO, 2 bài mỗi 5 phút"],
    ["notes", "Lời bình của tác giả", "AI soạn lời bình cho bài chưa có"],
    ["remind", "Nhắc việc", "Gửi tin nhắc đúng giờ, việc lặp tự chuyển lần kế tiếp"],
    ["digest", "Bản tin 8:00 sáng", "Tổng quan, việc hôm nay và bài sắp đăng"],
    ["seo", "Bài SEO 6:00 sáng", "AI tìm web, viết bài luân phiên Chủ quán / Cộng đồng game, lưu nháp và gửi bạn duyệt"],
  ];
  const flip = async (k: keyof Auto): Promise<void> => {
    if (!owner) return say("Chỉ chủ site được đổi.", "info");
    haptic("tap");
    const set = (v: boolean) => setBoot((b) => (b ? { ...b, auto: { ...b.auto, [k]: v } } : b));
    const prev = boot.auto[k];
    set(!prev);
    try { const r = await api<{ auto: Auto }>("toggleAuto", { key: k }); setBoot((b) => (b ? { ...b, auto: r.auto } : b)); }
    catch (e) { set(prev); say((e as Error).message, "error", () => void flip(k)); }
  };
  return (
    <>
      <h2>Việc tự động</h2>
      <div className="list">
        {rows.map(([k, t, d]) => (
          <button key={k} className="row" onClick={() => void flip(k)} role="switch" aria-checked={boot.auto[k]} aria-label={t} aria-disabled={!owner}>
            <div className="grow"><b>{t}</b><small className="hint">{d}</small></div>
            <span className={`sw ${boot.auto[k] ? "on" : ""}`} />
          </button>
        ))}
        <div className="row"><div className="grow"><b>Đăng bài hẹn giờ</b><small className="hint">Luôn bật · bot báo khi bài lên sóng</small></div><Send size={16} className="accent" /></div>
      </div>
      <p className="hint small pad0">Chạy mỗi 5 phút · lần gần nhất {boot.lastCron ? fmtDateTime(boot.lastCron) : "—"}</p>
      {owner && (
        <>
          <h2>Viết bài SEO ngay</h2>
          <div className="list">
            {(["owner", "gamer"] as const).map((k) => (
              <button key={k} className="row" onClick={async () => {
                haptic("tap");
                try { await api("seoNow", { campaign: k }); say(`Đã xếp hàng bài ${k === "owner" ? "Chủ quán" : "Cộng đồng game"} — vài phút nữa bot gửi bản nháp để duyệt.`, "success"); }
                catch (e) { say((e as Error).message, "error"); }
              }}>
                <div className="grow"><b>{k === "owner" ? "Chủ quán" : "Cộng đồng game"}</b><small className="hint">AI tìm web, đọc nguồn, viết nháp chuẩn SEO</small></div>
                <Send size={16} className="accent" />
              </button>
            ))}
          </div>
        </>
      )}
      {!owner && <p className="note"><Info size={16} /> Bạn là biên tập viên nên chỉ xem được các cài đặt này.</p>}
    </>
  );
}

export function SettingsBody({ data, patch }: { data: Settings; patch: (f: (d: Settings) => Settings) => void }) {
  const { api, say, owner } = useApp();
  const [pick, setPick] = useState<AiKey | null>(null);
  const [reply, setReply] = useState(data.reply);
  const [stranger, setStranger] = useState(data.strangerReply);
  const [saved, setSaved] = useState({ reply: data.reply, stranger: data.strangerReply });
  const [saving, setSaving] = useState(false);
  const dirty = reply !== saved.reply || stranger !== saved.stranger;

  const choose = async (key: AiKey, id: string): Promise<void> => {
    setPick(null);
    const prev = data.ai[key];
    if (id === prev) return;
    patch((d) => ({ ...d, ai: { ...d.ai, [key]: id } }));
    try { await api("setAi", { key, value: id }); say("Đã đổi mô hình AI"); }
    catch (e) { patch((d) => ({ ...d, ai: { ...d.ai, [key]: prev } })); say((e as Error).message, "error", () => void choose(key, id)); }
  };
  const save = async (): Promise<void> => {
    if (saving) return;
    setSaving(true);
    try { await api("setReply", { reply, strangerReply: stranger }); setSaved({ reply, stranger }); say("Đã lưu tin nhắn trả lời"); }
    catch (e) { say((e as Error).message, "error", () => void save()); }
    finally { setSaving(false); }
  };
  const name = (k: AiKey) => data.models[k].find((m) => m.id === data.ai[k])?.label ?? data.ai[k].split("/").pop() ?? "—";

  return (
    <>
      <h2>Mô hình AI</h2>
      <div className="list">
        {AI_ROWS.map(([k, label, I]) => (
          <button key={k} className="row" aria-label={`${label}: ${name(k)}. Bấm để đổi`} onClick={() => { haptic("tap"); if (owner) setPick(k); else say("Chỉ chủ site được đổi mô hình.", "info"); }}>
            <I size={18} className="accent" />
            <div className="grow"><b>{label}</b><small className="hint">{name(k)}</small></div>
            <ChevronRight size={16} className="hint" />
          </button>
        ))}
      </div>
      <h2>Tin nhắn người lạ</h2>
      <div className="card">
        <button className="inrow between swrow" role="switch" aria-checked={stranger} aria-label="Trả lời người lạ" aria-disabled={!owner} onClick={() => { if (!owner) return say("Chỉ chủ site được đổi.", "info"); haptic("tap"); setStranger(!stranger); }}>
          <div><b>Trả lời người lạ</b><small className="hint" style={{ display: "block" }}>Bot tự đáp khi người lạ nhắn tin</small></div>
          <span className={`sw ${stranger ? "on" : ""}`} />
        </button>
        <textarea rows={4} value={reply} disabled={!owner || !stranger} maxLength={1000} onChange={(e) => setReply(e.target.value)} placeholder={data.defaultReply} aria-label="Tin trả lời người lạ" />
        <small className="hint">Dùng {SITE_TAG} để tự thay bằng địa chỉ web. Để trống sẽ dùng tin mặc định.</small>
        {owner ? <button className="btn" disabled={!dirty || saving} onClick={() => void save()}>{saving ? <span className="spin sm" /> : <Check size={16} />} Lưu</button>
          : <small className="hint"><Info size={13} /> Chỉ chủ site được sửa phần này.</small>}
      </div>
      {pick && <ModelSheet title={AI_ROWS.find((r) => r[0] === pick)?.[1] ?? ""} models={data.models[pick]} value={data.ai[pick]} close={() => setPick(null)} choose={(id) => void choose(pick, id)} />}
    </>
  );
}

export function ModelSheet({ title, models, value, close, choose }: { title: string; models: AiModel[]; value: string; close: () => void; choose: (id: string) => void }) {
  const [q, setQ] = useState("");
  const shown = models.filter((m) => `${m.label} ${m.note}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <Sheet close={close}>
      <h3>{title}</h3>
      {models.length > 5 && <div className="search"><Search size={16} className="hint" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm mô hình…" aria-label="Tìm mô hình" /></div>}
      <div className="list" role="radiogroup" aria-label={title}>
        {shown.map((m) => (
          <button key={m.id} className="row" role="radio" aria-checked={m.id === value} onClick={() => { haptic("tap"); choose(m.id); }}>
            <span className={`radio ${m.id === value ? "on" : ""}`} />
            <div className="grow">
              <b>{m.label}</b>
              <small className="hint">{m.note}</small>
              <span className="badges">
                {ctxBadge(m.ctx) && <em>{ctxBadge(m.ctx)}</em>}
                {m.vision && <em><ImageIcon size={11} /> Ảnh</em>}
                {m.reasoning && <em><Brain size={11} /> Suy luận</em>}
              </span>
            </div>
          </button>
        ))}
        {!shown.length && <p className="hint pad">Không có mô hình phù hợp.</p>}
      </div>
    </Sheet>
  );
}

// ───────── Màn hình lỗi của route ─────────
