// Tài khoản của tôi ← app/routes/admin/account.tsx (+ mã API từ settings.tsx: intent token/revoke)
import { useCallback, useState } from "react";
import { Check, KeyRound, Lock, Monitor, Plus, Trash2 } from "lucide-react";
import { SCOPES } from "~/lib/perms";
import { fmtDateTime } from "~/lib/time";
import { ErrorState, Head, Primary, Sheet, SkRows, confirmTg, haptic, useApp, useLoad, useMainButton } from "../../kit";
import { Css, Lbl, SecretBox, useRun } from "./shared";

/** Quên mật khẩu cũ: bot gửi link đặt lại vào chat riêng (dùng một lần, 15 phút) */
export function PwLinkRow({ text = "Quên mật khẩu? Đặt lại qua Telegram", sub = "Bot gửi link một lần vào chat riêng, hết hạn 15 phút" }: { text?: string; sub?: string }) {
  const { api, say } = useApp();
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try { await api("pwLink"); haptic("ok"); say("Đã gửi link vào chat với bot. Đóng app để mở link.", "success"); }
    catch (e) { haptic("err"); say((e as Error).message, "error"); } finally { setBusy(false); }
  };
  return <button className="px-sec" disabled={busy} onClick={() => void go()}><KeyRound size={20} className="lead" /><span className="grow"><b>{busy ? "Đang gửi…" : text}</b><small className="hint" style={{ display: "block" }}>{sub}</small></span></button>;
}

type Acc = { u: { id: string; email: string; name: string; role: string; locale: string }; sessions: { ip: string | null; user_agent: string | null; created_at: number }[] };
type Tok = { id: string; name: string; prefix: string; scopes: string; last_used_at: number | null; expires_at: number | null; created_at: number; owner: string };
const SCOPE_LABEL: Record<string, string> = { "content:read": "Đọc nội dung", "content:write": "Ghi nội dung", "crm:read": "Đọc CRM", "crm:write": "Ghi CRM", "media:write": "Tải media", "ai:use": "Dùng AI" };
const ROLE: Record<string, string> = { owner: "Chủ sở hữu", admin: "Quản trị", editor: "Biên tập", author: "Tác giả", sales: "Kinh doanh", viewer: "Chỉ xem" };
const scopes = (s: string) => { try { return JSON.parse(s) as string[]; } catch { return []; } };

export function AccountSection({ close }: { close: () => void }) {
  const { adm } = useApp();
  const [sheet, setSheet] = useState<"pw" | "token" | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const fn = useCallback(async () => (await adm<Acc>("account")).data, [adm]);
  const l = useLoad(fn);
  // Mã API cần quyền cài đặt: không đủ quyền thì ẩn mục này
  const tfn = useCallback(async () => { try { return (await adm<{ tokens: Tok[] }>("settings")).data.tokens; } catch { return null; } }, [adm]);
  const t = useLoad(tfn);
  return (
    <>
      <Css />
      <Head title="Tài khoản của tôi" back={close} />
      {l.loading && !l.data ? <SkRows n={4} /> : l.error && !l.data ? <ErrorState text={l.error} retry={l.reload} /> : l.data && (
        <>
          <Profile u={l.data.u} reload={l.reload} hide={!!sheet} />
          <h2>Bảo mật</h2>
          <div className="list">
            <button className="px-sec" onClick={() => setSheet("pw")}><Lock size={20} className="lead" /><span className="grow"><b>Đổi mật khẩu</b><small className="hint" style={{ display: "block" }}>Các thiết bị khác sẽ bị đăng xuất</small></span></button>
            <PwLinkRow />
          </div>
          {t.data && (
            <>
              <div className="inrow between"><h2>Mã API</h2><button className="ghost fit px-btn" onClick={() => setSheet("token")}><Plus size={15} /> Tạo mã</button></div>
              <p className="hint small pad0">Dùng header <span className="px-mono">Authorization: Bearer bc_…</span> với /api/v1. Chỉ lưu bản băm; mã chỉ hiện một lần khi tạo.</p>
              <TokenList tokens={t.data} reload={t.reload} />
            </>
          )}
          <h2>Phiên đăng nhập đang hoạt động</h2>
          <div className="list">
            {l.data.sessions.map((s, i) => (
              <div key={i} className="row block" style={{ gap: 2 }}>
                <span style={{ display: "flex", gap: 8, alignItems: "center" }}><Monitor size={15} className="hint" />{fmtDateTime(s.created_at)} · <span className="px-mono">{s.ip ?? "?"}</span></span>
                <small className="hint" style={{ display: "block", wordBreak: "break-word" }}>{s.user_agent}</small>
              </div>
            ))}
            {!l.data.sessions.length && <p className="hint pad">Không có phiên nào.</p>}
          </div>
        </>
      )}
      {sheet === "pw" && <PwSheet close={() => setSheet(null)} />}
      {sheet === "token" && <TokenSheet close={() => setSheet(null)} done={(raw) => { setSheet(null); setSecret(raw); t.reload(); }} />}
      {secret && <SecretBox title="Mã API mới" secret={secret} note="Sao chép ngay: mã sẽ không hiện lại sau khi đóng." close={() => setSecret(null)} />}
    </>
  );
}

function Profile({ u, reload, hide }: { u: Acc["u"]; reload: () => void; hide: boolean }) {
  const { adm } = useApp();
  const { busy, run } = useRun();
  const [name, setName] = useState(u.name);
  const [locale, setLocale] = useState(u.locale === "en" ? "en" : "vi");
  const dirty = name.trim() !== u.name || locale !== (u.locale === "en" ? "en" : "vi");
  const save = async () => { if (dirty && !busy && await run(() => adm("account", { form: { intent: "profile", name: name.trim(), locale } }), "Đã lưu hồ sơ")) reload(); };
  const native = useMainButton({ text: "Lưu hồ sơ", enabled: dirty, loading: busy, onClick: () => void save(), visible: dirty && !hide });
  return (
    <div className="card">
      <div className="inrow nowrap"><span className="px-av">{(u.name || u.email).slice(0, 1).toUpperCase()}</span><span className="grow"><b>{u.email}</b><small className="hint">{ROLE[u.role] ?? u.role}</small></span></div>
      <Lbl label="Tên hiển thị"><input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /></Lbl>
      <Lbl label="Ngôn ngữ giao diện web"><div className="seg" style={{ marginBottom: 0 }}><button className={locale === "vi" ? "on" : ""} onClick={() => setLocale("vi")}>Tiếng Việt</button><button className={locale === "en" ? "on" : ""} onClick={() => setLocale("en")}>English</button></div></Lbl>
      <Primary native={native} text="Lưu hồ sơ" disabled={!dirty} loading={busy} onClick={() => void save()} />
    </div>
  );
}

function PwSheet({ close }: { close: () => void }) {
  const { adm } = useApp();
  const { busy, run } = useRun();
  const [f, setF] = useState({ current: "", next: "", confirm: "" });
  const prob = f.next && (f.next.length < 10 ? "Tối thiểu 10 ký tự." : !/[a-zA-Z]/.test(f.next) || !/[0-9]/.test(f.next) ? "Cần có cả chữ và số." : "");
  const mismatch = !!f.confirm && f.confirm !== f.next;
  const ok = !!f.current && !!f.next && !prob && f.next === f.confirm;
  const save = async () => { if (ok && !busy && await run(() => adm("account", { form: { intent: "password", ...f } }), "Đã đổi mật khẩu, các thiết bị khác đã bị đăng xuất")) close(); };
  const native = useMainButton({ text: "Đổi mật khẩu", enabled: ok, loading: busy, onClick: () => void save() });
  return (
    <Sheet close={close}>
      <h3>Đổi mật khẩu</h3>
      <Lbl label="Mật khẩu hiện tại"><input type="password" autoComplete="current-password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} /></Lbl>
      <Lbl label="Mật khẩu mới" help={prob || "Tối thiểu 10 ký tự, có cả chữ và số."}><input type="password" autoComplete="new-password" value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} /></Lbl>
      <Lbl label="Nhập lại mật khẩu mới" help={mismatch ? "Chưa khớp với mật khẩu mới." : undefined}><input type="password" autoComplete="new-password" value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} /></Lbl>
      <Primary native={native} text="Đổi mật khẩu" icon={<KeyRound size={16} />} disabled={!ok} loading={busy} onClick={() => void save()} />
    </Sheet>
  );
}

function TokenList({ tokens, reload }: { tokens: Tok[]; reload: () => void }) {
  const { adm } = useApp();
  const { busy, run } = useRun();
  const revoke = async (x: Tok) => {
    if (!(await confirmTg(`Thu hồi mã “${x.name}”? Ứng dụng đang dùng mã này sẽ ngừng hoạt động.`))) return;
    if (await run(() => adm("settings", { form: { intent: "revoke", id: x.id } }), "Đã thu hồi mã")) reload();
  };
  if (!tokens.length) return <div className="list"><p className="hint pad">Chưa có mã API nào.</p></div>;
  return (
    <div className="list">
      {tokens.map((x) => (
        <div key={x.id} className="row" style={{ minHeight: 64 }}>
          <span className="grow">
            <b>{x.name} <span className="px-mono hint">{x.prefix}…</span></b>
            <small className="hint" style={{ display: "block", whiteSpace: "normal" }}>{scopes(x.scopes).map((s) => SCOPE_LABEL[s] ?? s).join(", ")}</small>
            <small className="hint" style={{ display: "block" }}>Chủ: {x.owner} · Dùng cuối: {fmtDateTime(x.last_used_at, "chưa dùng")} · Hết hạn: {fmtDateTime(x.expires_at, "không")}</small>
          </span>
          <button className="del" style={{ width: 44, height: 44 }} disabled={busy} aria-label={`Thu hồi mã ${x.name}`} onClick={() => void revoke(x)}><Trash2 size={18} /></button>
        </div>
      ))}
    </div>
  );
}

function TokenSheet({ close, done }: { close: () => void; done: (raw: string) => void }) {
  const { adm } = useApp();
  const { busy, run } = useRun();
  const [name, setName] = useState("");
  const [days, setDays] = useState("");
  const [sel, setSel] = useState<string[]>(["content:read"]);
  const ok = sel.length > 0;
  const save = async () => {
    if (!ok || busy) return;
    const r = await run(() => adm<{ token?: string }>("settings", { form: { intent: "token", name: name.trim() || "AI agent", days: days.replace(/\D/g, ""), scopes: sel } }));
    if (r?.data.token) done(r.data.token);
  };
  const native = useMainButton({ text: "Tạo mã", enabled: ok, loading: busy, onClick: () => void save() });
  return (
    <Sheet close={close}>
      <h3>Tạo mã API</h3>
      <Lbl label="Tên"><input value={name} maxLength={60} placeholder="vd: Claude agent" onChange={(e) => setName(e.target.value)} /></Lbl>
      <Lbl label="Hết hạn sau (ngày)" help="Để trống = không hết hạn."><input inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, ""))} /></Lbl>
      <div className="px-lbl"><span>Phạm vi</span></div>
      <div className="list">
        {SCOPES.map((s) => (
          <button key={s} className="px-opt" role="checkbox" aria-checked={sel.includes(s)} onClick={() => { haptic("tap"); setSel(sel.includes(s) ? sel.filter((x) => x !== s) : [...sel, s]); }}>
            <span className="grow"><span style={{ display: "block" }}>{SCOPE_LABEL[s] ?? s}</span><small className="hint px-mono">{s}</small></span>
            <span className="task"><span className={`check ${sel.includes(s) ? "on" : ""}`}>{sel.includes(s) && <Check size={14} />}</span></span>
          </button>
        ))}
      </div>
      {!ok && <small className="late">Chọn ít nhất một phạm vi.</small>}
      <Primary native={native} text="Tạo mã" icon={<Plus size={16} />} disabled={!ok} loading={busy} onClick={() => void save()} />
    </Sheet>
  );
}
