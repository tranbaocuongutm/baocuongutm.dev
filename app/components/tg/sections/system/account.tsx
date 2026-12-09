// Tài khoản của tôi ← app/routes/admin/account.tsx (+ mã API từ settings.tsx: intent token/revoke)
import { useCallback, useState } from "react";
import { Check, KeyRound, Lock, Monitor, Plus, Trash2 } from "lucide-react";
import { SCOPES } from "~/lib/perms";
import { fmtDateTime } from "~/lib/time";
import { ErrorState, Head, Primary, Sheet, SkRows, confirmTg, haptic, useApp, useLoad, useMainButton } from "../../kit";
import { Css, Lbl, SecretBox, useRun } from "./shared";

/** Quên mật khẩu cũ: bot gửi link đặt lại vào chat riêng (dùng một lần, 15 phút) */
export function PwLinkRow({ text = "Quên mật khẩu? Đặt lại qua Telegram", sub = "Liên kết gửi vào Telegram, dùng được 15 phút" }: { text?: string; sub?: string }) {
  const { api, say } = useApp();
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try { await api("pwLink"); haptic("ok"); say("Đã gửi liên kết vào Telegram. Đóng app để mở.", "success"); }
    catch (e) { haptic("err"); say((e as Error).message, "error"); } finally { setBusy(false); }
  };
  return <button className="px-sec" disabled={busy} onClick={() => void go()}><KeyRound size={20} className="lead" /><span className="grow"><b>{busy ? "Đang gửi…" : text}</b><small className="hint" style={{ display: "block" }}>{sub}</small></span></button>;
}

type Acc = { u: { id: string; email: string; name: string; role: string; locale: string }; sessions: { ip: string | null; user_agent: string | null; created_at: number }[] };
type Tok = { id: string; name: string; prefix: string; scopes: string; last_used_at: number | null; expires_at: number | null; created_at: number; owner: string };
const SCOPE_LABEL: Record<string, string> = { "content:read": "Xem nội dung", "content:write": "Sửa nội dung", "crm:read": "Xem khách hàng", "crm:write": "Sửa khách hàng", "media:write": "Tải ảnh lên", "ai:use": "Dùng AI" };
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
            <details className="card" style={{ marginTop: 12 }}>
              <summary style={{ minHeight: 44, display: "flex", alignItems: "center", fontWeight: 600 }}>Nâng cao: mã kết nối ứng dụng khác</summary>
              <p className="hint small" style={{ margin: "0 0 8px" }}>Mã chỉ hiện một lần khi tạo.</p>
              <button className="ghost px-btn" style={{ width: "100%", marginBottom: 10 }} onClick={() => setSheet("token")}><Plus size={15} /> Tạo mã mới</button>
              <TokenList tokens={t.data} reload={t.reload} />
            </details>
          )}
          <h2>Thiết bị đang đăng nhập</h2>
          <div className="list">
            {l.data.sessions.map((s, i) => (
              <div key={i} className="row block" style={{ gap: 2 }}>
                <span style={{ display: "flex", gap: 8, alignItems: "center" }}><Monitor size={15} className="hint" />{fmtDateTime(s.created_at)}</span>
                <small className="hint" style={{ display: "block", wordBreak: "break-word" }}>{s.user_agent}</small>
              </div>
            ))}
            {!l.data.sessions.length && <p className="hint pad">Chưa có thiết bị nào.</p>}
          </div>
        </>
      )}
      {sheet === "pw" && <PwSheet close={() => setSheet(null)} />}
      {sheet === "token" && <TokenSheet close={() => setSheet(null)} done={(raw) => { setSheet(null); setSecret(raw); t.reload(); }} />}
      {secret && <SecretBox title="Mã mới" secret={secret} note="Hãy chép ngay. Mã sẽ không hiện lại." close={() => setSecret(null)} />}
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
      <Lbl label="Ngôn ngữ"><div className="seg" style={{ marginBottom: 0 }}><button className={locale === "vi" ? "on" : ""} onClick={() => setLocale("vi")}>Tiếng Việt</button><button className={locale === "en" ? "on" : ""} onClick={() => setLocale("en")}>English</button></div></Lbl>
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
  const save = async () => { if (ok && !busy && await run(() => adm("account", { form: { intent: "password", ...f } }), "Đã đổi mật khẩu")) close(); };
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
    if (!(await confirmTg(`Thu hồi mã “${x.name}”? Ứng dụng đang dùng mã sẽ ngừng chạy.`))) return;
    if (await run(() => adm("settings", { form: { intent: "revoke", id: x.id } }), "Đã thu hồi mã")) reload();
  };
  if (!tokens.length) return <div className="list"><p className="hint pad">Chưa có mã nào.</p></div>;
  return (
    <div className="list">
      {tokens.map((x) => (
        <div key={x.id} className="row" style={{ minHeight: 64 }}>
          <span className="grow">
            <b style={{ wordBreak: "break-word" }}>{x.name}</b>
            <small className="hint" style={{ display: "block", whiteSpace: "normal" }}>{scopes(x.scopes).map((s) => SCOPE_LABEL[s] ?? s).join(", ")}</small>
            <small className="hint" style={{ display: "block", whiteSpace: "normal" }}>Dùng lần cuối: {fmtDateTime(x.last_used_at, "chưa dùng")} · Hết hạn: {fmtDateTime(x.expires_at, "không")}</small>
          </span>
          <button className="del" style={{ width: 44, height: 44 }} disabled={busy} title="Thu hồi mã" aria-label={`Thu hồi mã ${x.name}`} onClick={() => void revoke(x)}><Trash2 size={18} /></button>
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
      <h3>Tạo mã mới</h3>
      <Lbl label="Tên gợi nhớ"><input value={name} maxLength={60} placeholder="Ví dụ: Trợ lý AI" onChange={(e) => setName(e.target.value)} /></Lbl>
      <Lbl label="Hết hạn sau (ngày, không bắt buộc)" help="Để trống thì không hết hạn."><input inputMode="numeric" value={days} placeholder="Ví dụ: 30" onChange={(e) => setDays(e.target.value.replace(/\D/g, ""))} /></Lbl>
      <div className="px-lbl"><span>Được phép</span></div>
      <div className="list">
        {SCOPES.map((s) => (
          <button key={s} className="px-opt" role="checkbox" aria-checked={sel.includes(s)} onClick={() => { haptic("tap"); setSel(sel.includes(s) ? sel.filter((x) => x !== s) : [...sel, s]); }}>
            <span className="grow"><span style={{ display: "block" }}>{SCOPE_LABEL[s] ?? s}</span></span>
            <span className="task"><span className={`check ${sel.includes(s) ? "on" : ""}`}>{sel.includes(s) && <Check size={14} />}</span></span>
          </button>
        ))}
      </div>
      {!ok && <small className="late">Hãy chọn ít nhất một mục.</small>}
      <Primary native={native} text="Tạo mã" icon={<Plus size={16} />} disabled={!ok} loading={busy} onClick={() => void save()} />
    </Sheet>
  );
}
