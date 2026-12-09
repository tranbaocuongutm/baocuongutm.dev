// Người dùng & phân quyền ← app/routes/admin/users.tsx
import { useCallback, useMemo, useState } from "react";
import { KeyRound, Lock, LockOpen, RefreshCw, Search, UserPlus, Users } from "lucide-react";
import { fmtDateTime } from "~/lib/time";
import { Empty, ErrorState, Head, Primary, Sheet, SkRows, confirmTg, haptic, useApp, useLoad, useMainButton } from "../../kit";
import { Css, Lbl, Pick, SecretBox, genPassword, useRun, type Opt } from "./shared";

type U = { id: string; email: string; name: string; role: string; locale: string; status: string; last_login_at: number | null; created_at: number };
type Data = { users: U[]; me: { id: string; role: string; name: string } };

const ROLE: Record<string, [string, string]> = {
  owner: ["Chủ sở hữu", "Toàn quyền, cấp được quyền owner"],
  admin: ["Quản trị", "Toàn quyền"],
  editor: ["Biên tập", "Nội dung, poster, media, xem CRM"],
  author: ["Tác giả", "Viết bài của mình, gửi duyệt"],
  sales: ["Kinh doanh", "Quản lý CRM"],
  viewer: ["Chỉ xem", "Chỉ xem, không sửa"],
};
const roleOpts = (me: string, cur?: string): Opt[] =>
  Object.keys(ROLE).filter((r) => r !== "owner" || me === "owner" || cur === "owner").map((r) => ({ value: r, label: ROLE[r][0], hint: ROLE[r][1] }));

export function UsersSection({ close }: { close: () => void }) {
  const { adm } = useApp();
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<U | "new" | null>(null);
  const [secret, setSecret] = useState<{ title: string; pw: string } | null>(null);
  const fn = useCallback(async () => (await adm<Data>("users")).data, [adm]);
  const l = useLoad(fn);
  const users = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (l.data?.users ?? []).filter((u) => !s || (u.name + " " + u.email).toLowerCase().includes(s));
  }, [l.data, q]);
  const me = l.data?.me;
  return (
    <>
      <Css />
      <Head title="Người dùng" back={close} right={me && <button className="icon" aria-label="Thêm người dùng" onClick={() => setSel("new")}><UserPlus size={18} /></button>} />
      {l.loading && !l.data ? <SkRows n={5} /> : l.error && !l.data ? <ErrorState text={l.error} retry={l.reload} /> : l.data && me && (
        <>
          {l.data.users.length > 5 && <label className="search" style={{ marginBottom: 12 }}><Search size={16} className="hint" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm tên hoặc email" aria-label="Tìm người dùng" /></label>}
          {!users.length ? <Empty icon={Users} text={q ? "Không tìm thấy ai khớp." : "Chưa có người dùng."} action="Thêm người dùng" onAction={() => setSel("new")} /> : (
            <div className="list">
              {users.map((u) => (
                <button key={u.id} className="row" style={{ minHeight: 64 }} onClick={() => { haptic("tap"); setSel(u); }}>
                  <span className="px-av">{(u.name || u.email).slice(0, 1).toUpperCase()}</span>
                  <span className="grow">
                    <b style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{u.name}{u.id === me.id ? " (bạn)" : ""}</b>
                    <small className="hint" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", display: "block" }}>{u.email}</small>
                    <small className="hint">{u.last_login_at ? `Đăng nhập ${fmtDateTime(u.last_login_at)}` : "Chưa đăng nhập"}</small>
                  </span>
                  <span style={{ display: "flex", flexDirection: "column", gap: 4, alignItems: "flex-end" }}>
                    <em className="px-tag">{ROLE[u.role]?.[0] ?? u.role}</em>
                    {u.status !== "active" && <em className="px-tag bad"><Lock size={10} /> Đã khoá</em>}
                  </span>
                </button>
              ))}
            </div>
          )}
          <p className="hint small pad0">Quyền theo vai trò: owner/admin toàn quyền · editor nội dung · author viết bài của mình · sales CRM · viewer chỉ xem.</p>
        </>
      )}
      {sel === "new" && me && <CreateSheet me={me.role} close={() => setSel(null)} done={(pw, email) => { setSel(null); setSecret({ title: `Mật khẩu tạm của ${email}`, pw }); l.reload(); }} />}
      {sel && sel !== "new" && me && <EditSheet u={sel} me={me} close={() => setSel(null)} changed={(pw) => { setSel(null); if (pw) setSecret({ title: `Mật khẩu mới của ${sel.email}`, pw }); l.reload(); }} />}
      {secret && <SecretBox title={secret.title} secret={secret.pw} note="Mật khẩu chỉ hiện một lần này. Hãy sao chép và gửi cho người dùng, họ nên đổi ngay sau khi đăng nhập." close={() => setSecret(null)} />}
    </>
  );
}

function PwField({ value, set }: { value: string; set: (v: string) => void }) {
  return (
    <Lbl label="Mật khẩu tạm" help="Tối thiểu 10 ký tự, có cả chữ và số.">
      <div className="inrow nowrap">
        <input value={value} onChange={(e) => set(e.target.value)} autoComplete="off" autoCapitalize="off" spellCheck={false} style={{ fontFamily: "ui-monospace,Menlo,monospace" }} />
        <button type="button" className="icon" aria-label="Tạo mật khẩu ngẫu nhiên" style={{ width: 44, height: 44 }} onClick={() => { haptic("tap"); set(genPassword()); }}><RefreshCw size={17} /></button>
      </div>
    </Lbl>
  );
}

function CreateSheet({ me, close, done }: { me: string; close: () => void; done: (pw: string, email: string) => void }) {
  const { adm } = useApp();
  const { busy, run } = useRun();
  const [f, setF] = useState({ name: "", email: "", role: "author", pw: genPassword() });
  const ok = /^[^@\s]+@[^@\s]+$/.test(f.email.trim()) && f.pw.length >= 10;
  const save = async () => {
    if (!ok || busy) return;
    const r = await run(() => adm("users", { form: { intent: "create", name: f.name.trim() || f.email.trim(), email: f.email.trim(), password: f.pw, role: f.role } }), "Đã tạo tài khoản");
    if (r) done(f.pw, f.email.trim());
  };
  const native = useMainButton({ text: "Tạo tài khoản", enabled: ok, loading: busy, onClick: () => void save() });
  return (
    <Sheet close={close}>
      <h3>Thêm người dùng</h3>
      <Lbl label="Tên"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Họ tên hiển thị" /></Lbl>
      <Lbl label="Email"><input type="email" inputMode="email" autoCapitalize="off" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="ten@example.com" /></Lbl>
      <Lbl label="Vai trò"><Pick title="Chọn vai trò" value={f.role} options={roleOpts(me)} onChange={(v) => setF({ ...f, role: v })} /></Lbl>
      <PwField value={f.pw} set={(pw) => setF({ ...f, pw })} />
      <Primary native={native} text="Tạo tài khoản" icon={<UserPlus size={16} />} disabled={!ok} loading={busy} onClick={() => void save()} />
    </Sheet>
  );
}

function EditSheet({ u, me, close, changed }: { u: U; me: { id: string; role: string }; close: () => void; changed: (pw?: string) => void }) {
  const { adm } = useApp();
  const { busy, run } = useRun();
  const [name, setName] = useState(u.name);
  const [role, setRole] = useState(u.role);
  const self = u.id === me.id;
  const locked = u.role === "owner" && me.role !== "owner";
  const dirty = name.trim() !== u.name || role !== u.role;
  const post = (intent: string, extra: Record<string, string> = {}) => adm("users", { form: { intent, id: u.id, role: u.role, name: u.name, ...extra } });
  const save = async () => {
    if (!dirty || busy || !name.trim()) return;
    const r = await run(() => adm("users", { form: { intent: "update", id: u.id, name: name.trim(), role } }), "Đã lưu");
    if (r) changed();
  };
  const native = useMainButton({ text: "Lưu thay đổi", enabled: dirty && !!name.trim() && !locked, loading: busy, onClick: () => void save(), visible: !locked });
  const toggle = async () => {
    const off = u.status === "active";
    if (off && !(await confirmTg(`Khoá tài khoản ${u.email}? Người này sẽ bị đăng xuất khỏi mọi thiết bị.`))) return;
    if (await run(() => post("toggle"), off ? "Đã khoá tài khoản" : "Đã mở khoá")) changed();
  };
  const reset = async () => {
    if (!(await confirmTg(`Đặt lại mật khẩu cho ${u.email}? Người này sẽ bị đăng xuất khỏi mọi thiết bị.`))) return;
    const pw = genPassword();
    if (await run(() => post("reset", { password: pw }), "Đã đặt lại mật khẩu")) changed(pw);
  };
  return (
    <Sheet close={close}>
      <h3>{u.name}</h3>
      <p className="hint small" style={{ margin: 0 }}>{u.email} · {u.status === "active" ? "Đang hoạt động" : "Đã khoá"}<br />Tạo {fmtDateTime(u.created_at)} · Đăng nhập cuối {fmtDateTime(u.last_login_at, "chưa có")}</p>
      {locked && <div className="note">Chỉ owner mới sửa được tài khoản owner.</div>}
      <Lbl label="Tên hiển thị"><input value={name} disabled={locked} onChange={(e) => setName(e.target.value)} /></Lbl>
      <Lbl label="Vai trò" help={self ? "Bạn không thể tự đổi vai trò của mình." : ROLE[role]?.[1]}>
        <Pick title="Chọn vai trò" value={role} options={roleOpts(me.role, u.role)} onChange={setRole} disabled={locked || self} />
      </Lbl>
      <Primary native={native} text="Lưu thay đổi" disabled={!dirty || !name.trim() || locked} loading={busy} onClick={() => void save()} />
      {!self && !locked && (
        <div className="actions">
          <button className="ghost px-btn" disabled={busy} onClick={() => void toggle()}>{u.status === "active" ? <><Lock size={16} /> Khoá</> : <><LockOpen size={16} /> Mở khoá</>}</button>
          <button className="ghost px-btn" disabled={busy} onClick={() => void reset()}><KeyRound size={16} /> Đặt lại mật khẩu</button>
        </div>
      )}
      {!self && !locked && <p className="hint small" style={{ margin: 0 }}>Trang web không có thao tác xoá tài khoản; hãy khoá tài khoản để ngăn đăng nhập.</p>}
    </Sheet>
  );
}
