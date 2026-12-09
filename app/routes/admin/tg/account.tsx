// /admin/tg/account — Tài khoản của tôi ← app/routes/admin/account.tsx (intent: profile, password)
// + mã kết nối ứng dụng khác từ settings.tsx (intent: token, revoke; chỉ hiện khi có quyền cài đặt)
// + "Quên mật khẩu? Đặt lại qua Telegram" (pwLink)
import { useState } from "react";
import { Check, Copy, KeyRound, Lock, Monitor, Plus, Trash2 } from "lucide-react";
import { can, SCOPES } from "~/lib/perms";
import { fmtDateTime } from "~/lib/time";
import { confirmTg, haptic, useAdmAction, useAdmQuery, useApiAction, useTg } from "~/components/tg/core";
import { Btn, Card, Field, Group, List, MainAction, QueryView, Row, Screen, Select, Sheet, SkForm, Switch } from "~/components/tg/ui";

type Acc = { u: { id: string; email: string; name: string; role: string; locale: string }; sessions: { ip: string | null; user_agent: string | null; created_at: number }[] };
type Tok = { id: string; name: string; prefix: string; scopes: string; last_used_at: number | null; expires_at: number | null; created_at: number; owner: string };
const SCOPE_LABEL: Record<string, string> = { "content:read": "Xem nội dung", "content:write": "Sửa nội dung", "crm:read": "Xem khách hàng", "crm:write": "Sửa khách hàng", "media:write": "Tải ảnh lên", "ai:use": "Dùng AI" };
const ROLE: Record<string, string> = { owner: "Chủ site", admin: "Quản trị", editor: "Biên tập", author: "Tác giả", sales: "Bán hàng", viewer: "Chỉ xem" };
const IN = "input w-full rounded-xl bg-paper";
const scopes = (s: string) => { try { return JSON.parse(s) as string[]; } catch { return []; } };
function device(ua: string | null) {
  if (!ua) return "Thiết bị lạ";
  const os = /iPhone|iPad/.test(ua) ? "iPhone/iPad" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS/.test(ua) ? "Máy Mac" : "Thiết bị khác";
  const br = /Telegram/i.test(ua) ? "Telegram" : /Edg\//.test(ua) ? "Edge" : /Chrome|CriOS/.test(ua) ? "Chrome" : /Firefox/.test(ua) ? "Firefox" : /Safari/.test(ua) ? "Safari" : "";
  return br ? os + " · " + br : os;
}

export default function AccountScreen() {
  const { boot } = useTg();
  const [pw, setPw] = useState(false);
  const [tok, setTok] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  const q = useAdmQuery<Acc>("account");
  const role = boot.me.webRole;
  const canTokens = !!role && can(role, "settings.write");
  const tokens = useAdmQuery<{ tokens: Tok[] }>("settings", undefined, { enabled: canTokens, retry: false });
  const link = useApiAction("pwLink", { ok: "Đã gửi liên kết vào Telegram. Đóng app để mở." });
  const revoke = useAdmAction("settings", { refresh: ["settings"], ok: "Đã thu hồi mã" });
  const anySheet = pw || tok || !!secret;

  return (
    <Screen title="Tài khoản của tôi" back>
      <QueryView q={q} skeleton={<SkForm n={3} />}>
        {(d) => (
          <>
            <Profile u={d.u} hide={anySheet} />
            <Group title="Bảo mật">
              <List>
                <Row icon={Lock} title="Đổi mật khẩu" sub="Các thiết bị khác sẽ bị đăng xuất" onClick={() => setPw(true)} chevron />
                <Row icon={KeyRound} title={link.isPending ? "Đang gửi…" : "Quên mật khẩu? Đặt lại qua Telegram"} sub="Bot gửi liên kết dùng 1 lần, hết hạn sau 15 phút" onClick={() => !link.isPending && link.mutate({})} />
              </List>
            </Group>
            {canTokens && tokens.data && (
              <Group title="Kết nối ứng dụng khác" right={<button type="button" onClick={() => setTok(true)} className="flex min-h-11 items-center gap-1 px-1 text-[14px] font-semibold text-[var(--link)]"><Plus size={16} />Tạo mã</button>}>
                <p className="mb-2 px-1 text-[13px] text-muted">Cấp mã để công cụ hoặc trợ lý AI làm việc thay bạn. Mã chỉ hiện một lần khi tạo.</p>
                {tokens.data.tokens.length ? (
                  <List>{tokens.data.tokens.map((x) => (
                    <div key={x.id} className="flex items-center gap-2 px-3.5 py-2.5">
                      <div className="min-w-0 flex-1">
                        <div className="break-words text-[15px] font-medium">{x.name}</div>
                        <div className="text-[13px] text-muted">{scopes(x.scopes).map((s) => SCOPE_LABEL[s] ?? s).join(", ")}</div>
                        <div className="text-[12px] text-muted">Dùng lần cuối: {fmtDateTime(x.last_used_at, "chưa dùng")} · Hết hạn: {fmtDateTime(x.expires_at, "không")}</div>
                      </div>
                      <button type="button" aria-label={"Thu hồi mã " + x.name} disabled={revoke.isPending} className="grid size-11 shrink-0 place-items-center rounded-xl text-danger active:bg-fill disabled:opacity-50"
                        onClick={async () => { if (await confirmTg("Thu hồi mã “" + x.name + "”? Ứng dụng đang dùng mã sẽ ngừng chạy.")) revoke.mutate({ form: { intent: "revoke", id: x.id } }); }}><Trash2 size={18} /></button>
                    </div>
                  ))}</List>
                ) : <p className="px-1 text-[14px] text-muted">Chưa có mã nào.</p>}
              </Group>
            )}
            <Group title={"Thiết bị đang đăng nhập (" + d.sessions.length + ")"}>
              {d.sessions.length ? (
                <List>{d.sessions.map((s, i) => <Row key={i} icon={Monitor} title={device(s.user_agent)} sub={fmtDateTime(s.created_at)} />)}</List>
              ) : <p className="px-1 text-[14px] text-muted">Chưa có thiết bị nào.</p>}
            </Group>
          </>
        )}
      </QueryView>
      {pw && <PwSheet onClose={() => setPw(false)} />}
      {tok && <TokenSheet onClose={() => setTok(false)} done={(raw) => { setTok(false); setSecret(raw); }} />}
      <Sheet open={!!secret} onClose={() => setSecret(null)} title="Mã mới">
        <SecretBody secret={secret ?? ""} />
      </Sheet>
    </Screen>
  );
}

function Profile({ u, hide }: { u: Acc["u"]; hide: boolean }) {
  const loc = u.locale === "en" ? "en" : "vi";
  const [name, setName] = useState(u.name);
  const [locale, setLocale] = useState(loc);
  const save = useAdmAction("account", { refresh: ["account"], ok: "Đã lưu hồ sơ" });
  const dirty = name.trim() !== u.name || locale !== loc;
  return (
    <>
      <Card className="mb-5 flex items-center gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-accent text-[17px] font-bold text-[var(--accent-ink)]">{(u.name || u.email).slice(0, 1).toUpperCase()}</span>
        <span className="min-w-0 flex-1"><b className="block truncate text-[15px]">{u.email}</b><span className="text-[13px] text-muted">{ROLE[u.role] ?? u.role}</span></span>
      </Card>
      <Field label="Tên hiển thị"><input className={IN} value={name} maxLength={80} placeholder="Ví dụ: Nguyễn Văn An" onChange={(e) => setName(e.target.value)} /></Field>
      <Field label="Ngôn ngữ"><Select label="Ngôn ngữ" value={locale} options={[{ value: "vi", label: "Tiếng Việt" }, { value: "en", label: "English" }]} onChange={setLocale} /></Field>
      <MainAction text="Lưu hồ sơ" visible={dirty && !hide} enabled={!!name.trim()} loading={save.isPending} onClick={() => save.mutate({ form: { intent: "profile", name: name.trim(), locale } })} />
    </>
  );
}

function PwSheet({ onClose }: { onClose: () => void }) {
  const [f, setF] = useState({ current: "", next: "", confirm: "" });
  const save = useAdmAction("account", { refresh: ["account"], ok: "Đã đổi mật khẩu. Các thiết bị khác đã bị đăng xuất." });
  const prob = f.next && (f.next.length < 10 ? "Ít nhất 10 ký tự." : !/[a-zA-Z]/.test(f.next) || !/[0-9]/.test(f.next) ? "Cần có cả chữ và số." : "");
  const mismatch = !!f.confirm && f.confirm !== f.next;
  const ok = !!f.current && !!f.next && !prob && f.next === f.confirm;
  const submit = () => { if (ok && !save.isPending) save.mutate({ form: { intent: "password", current: f.current, next: f.next, confirm: f.confirm } }, { onSuccess: onClose }); };
  return (
    <Sheet open onClose={onClose} title="Đổi mật khẩu" footer={<Btn kind="primary" full icon={KeyRound} disabled={!ok} loading={save.isPending} onClick={submit}>Đổi mật khẩu</Btn>}>
      <div className="p-3.5 pt-2">
        <Field label="Mật khẩu hiện tại"><input className={IN} type="password" autoComplete="current-password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} /></Field>
        <Field label="Mật khẩu mới" hint={prob || "Ít nhất 10 ký tự, có cả chữ và số."}><input className={IN} type="password" autoComplete="new-password" value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} /></Field>
        <Field label="Nhập lại mật khẩu mới" hint={mismatch ? "Chưa khớp với mật khẩu mới." : undefined}><input className={IN} type="password" autoComplete="new-password" value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} /></Field>
      </div>
    </Sheet>
  );
}

function TokenSheet({ onClose, done }: { onClose: () => void; done: (raw: string) => void }) {
  const [name, setName] = useState("");
  const [days, setDays] = useState("");
  const [sel, setSel] = useState<string[]>(["content:read"]);
  const create = useAdmAction<{ token?: string }>("settings", { refresh: ["settings"] });
  const ok = sel.length > 0;
  const submit = () => {
    if (!ok || create.isPending) return;
    create.mutate({ form: { intent: "token", name: name.trim() || "AI agent", days, scopes: sel } }, { onSuccess: (r) => { if (r.data.token) done(r.data.token); } });
  };
  return (
    <Sheet open onClose={onClose} title="Tạo mã mới" footer={<Btn kind="primary" full icon={Plus} disabled={!ok} loading={create.isPending} onClick={submit}>Tạo mã</Btn>}>
      <div className="p-3.5 pt-2">
        <Field label="Tên gợi nhớ"><input className={IN} value={name} maxLength={60} placeholder="Ví dụ: Trợ lý AI" onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Hết hạn sau (ngày, không bắt buộc)" hint="Để trống thì không hết hạn."><input className={IN} inputMode="numeric" value={days} placeholder="Ví dụ: 30" onChange={(e) => setDays(e.target.value.replace(/\D/g, ""))} /></Field>
        <div className="mb-1.5 px-1 text-[13px] font-semibold text-muted">Được phép</div>
        <List className="!bg-bg">
          {SCOPES.map((s) => <Switch key={s} label={SCOPE_LABEL[s] ?? s} on={sel.includes(s)} onChange={(v) => setSel(v ? [...sel, s] : sel.filter((x) => x !== s))} />)}
        </List>
        {!ok && <p className="mt-1.5 px-1 text-[12px] text-danger">Hãy chọn ít nhất một mục.</p>}
      </div>
    </Sheet>
  );
}

function SecretBody({ secret }: { secret: string }) {
  const { say } = useTg();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(secret); setCopied(true); haptic("ok"); } catch { say("Không sao chép tự động được, hãy bấm giữ để chép.", "info"); }
  };
  return (
    <div className="grid gap-3 p-3.5 pt-2">
      <p className="text-[13px] text-muted">Hãy chép ngay. Mã sẽ không hiện lại.</p>
      <div className="select-all break-all rounded-xl bg-fill p-3 font-mono text-[13px]">{secret}</div>
      <Btn full kind="primary" icon={copied ? Check : Copy} onClick={() => void copy()}>{copied ? "Đã chép" : "Chép mã"}</Btn>
    </div>
  );
}
