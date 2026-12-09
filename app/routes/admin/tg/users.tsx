// /admin/tg/users — Người dùng
import { useState } from "react";
import { useSearchParams } from "react-router";
import { KeyRound, Lock, LockOpen, RefreshCw, UserPlus, Users } from "lucide-react";
import { fmtDateTime } from "~/lib/time";
import { ROLES } from "~/lib/perms";
import { confirmTg, haptic, useAdmAction, useAdmQuery, useTg } from "~/components/tg/core";
import { Badge, Btn, Card, Field, List, Note, QueryView, Row, Screen, SearchBox, Select, Sheet, SkRows } from "~/components/tg/ui";
import { SecretSheet, genPassword } from "~/components/tg/parts/sys-shared";

type U = { id: string; email: string; name: string; role: string; locale: string; status: string; last_login_at: number | null; created_at: number };
type Data = { users: U[]; me: { id: string; role: string; name: string } };

const ROLE: Record<string, [string, string]> = {
  owner: ["Chủ site", "Làm được mọi việc"],
  admin: ["Quản trị", "Làm được mọi việc"],
  editor: ["Biên tập", "Sửa nội dung, ảnh, xem khách hàng"],
  author: ["Tác giả", "Viết bài của mình rồi gửi duyệt"],
  sales: ["Bán hàng", "Chăm sóc khách hàng"],
  viewer: ["Chỉ xem", "Chỉ xem, không sửa"],
};
const roleOpts = (me: string, cur?: string) =>
  ROLES.filter((r) => r !== "owner" || me === "owner" || cur === "owner").map((r) => ({ value: r as string, label: ROLE[r][0], hint: ROLE[r][1] }));
const pwOk = (p: string) => p.length >= 10 && /[A-Za-z]/.test(p) && /\d/.test(p);
const mono = { fontFamily: "ui-monospace,Menlo,monospace" } as const;

type Sel = null | "new" | { id: string };

export default function UsersScreen() {
  const q = useAdmQuery<Data>("users");
  const [sp, setSp] = useSearchParams();
  const s = sp.get("q") ?? "";
  const [sel, setSel] = useState<Sel>(null);
  const [secret, setSecret] = useState<{ title: string; pw: string } | null>(null);
  const setQ = (v: string) => setSp((p) => { const n = new URLSearchParams(p); if (v) n.set("q", v); else n.delete("q"); return n; }, { replace: true });
  const me = q.data?.me;
  const key = s.trim().toLowerCase();
  const cur = typeof sel === "object" && sel ? q.data?.users.find((u) => u.id === sel.id) : undefined;

  return (
    <Screen title="Người dùng" back right={me && (
      <button type="button" aria-label="Thêm người dùng" onClick={() => { haptic("tap"); setSel("new"); }} className="grid size-11 place-items-center rounded-full text-[var(--link)] active:bg-fill"><UserPlus size={22} /></button>
    )}>
      <QueryView q={q} skeleton={<SkRows n={6} media />}>
        {(d) => {
          const list = d.users.filter((u) => !key || `${u.name} ${u.email}`.toLowerCase().includes(key));
          return (
            <>
              {(d.users.length > 5 || s) && <SearchBox value={s} onChange={setQ} placeholder="Tìm tên hoặc email" />}
              {!list.length ? (
                <div className="grid justify-items-center gap-3 px-4 py-10 text-center">
                  <div className="grid size-14 place-items-center rounded-full bg-fill text-muted"><Users size={26} /></div>
                  <p className="max-w-[280px] text-[14px] text-muted">{s ? "Không tìm thấy ai." : "Chưa có người dùng."}</p>
                  <Btn onClick={() => setSel("new")}>Thêm người dùng</Btn>
                </div>
              ) : (
                <List>
                  {list.map((u) => (
                    <Row key={u.id} onClick={() => setSel({ id: u.id })} chevron
                      media={<span className="grid size-10 shrink-0 place-items-center rounded-full bg-fill font-bold text-accent">{(u.name || u.email).slice(0, 1).toUpperCase()}</span>}
                      title={<>{u.name}{u.id === d.me.id && <span className="font-normal text-muted"> (bạn)</span>}</>}
                      sub={u.email}
                      right={<span className="flex flex-col items-end gap-1"><Badge tone="accent">{ROLE[u.role]?.[0] ?? u.role}</Badge>{u.status !== "active" && <Badge tone="danger">Đã khoá</Badge>}</span>} />
                  ))}
                </List>
              )}
            </>
          );
        }}
      </QueryView>
      {me && sel === "new" && <CreateSheet me={me.role} onClose={() => setSel(null)} done={(pw, email) => { setSel(null); setSecret({ title: `Mật khẩu tạm của ${email}`, pw }); }} />}
      {me && cur && <EditSheet key={cur.id} u={cur} me={me} onClose={() => setSel(null)} done={(pw) => { setSel(null); if (pw) setSecret({ title: `Mật khẩu mới của ${cur.email}`, pw }); }} />}
      <SecretSheet open={!!secret} title={secret?.title ?? ""} secret={secret?.pw ?? ""} note="Chỉ hiện một lần. Hãy chép và gửi cho họ." onClose={() => setSecret(null)} />
    </Screen>
  );
}

function PwField({ value, set, label = "Mật khẩu tạm" }: { value: string; set: (v: string) => void; label?: string }) {
  return (
    <Field label={label} hint="Ít nhất 10 ký tự, có cả chữ và số.">
      <div className="flex items-center gap-2">
        <input className="input min-w-0 flex-1" style={mono} value={value} onChange={(e) => set(e.target.value)} autoComplete="off" autoCapitalize="off" spellCheck={false} />
        <button type="button" aria-label="Tạo mật khẩu mới" onClick={() => { haptic("tap"); set(genPassword()); }} className="grid size-11 shrink-0 place-items-center rounded-xl bg-fill text-[var(--link)]"><RefreshCw size={18} /></button>
      </div>
    </Field>
  );
}

function CreateSheet({ me, onClose, done }: { me: string; onClose: () => void; done: (pw: string, email: string) => void }) {
  const { say } = useTg();
  const act = useAdmAction("users", { refresh: ["users"] });
  const [f, setF] = useState({ name: "", email: "", role: "author", pw: genPassword() });
  const email = f.email.trim();
  const ok = /^[^@\s]+@[^@\s]+$/.test(email) && pwOk(f.pw);
  const save = () => {
    if (!ok || act.isPending) return;
    act.mutate({ form: { intent: "create", name: f.name.trim() || email, email, password: f.pw, role: f.role } }, { onSuccess: () => { say("Đã tạo tài khoản"); done(f.pw, email); } });
  };
  return (
    <Sheet open onClose={onClose} title="Thêm người dùng" footer={<Btn kind="primary" full icon={UserPlus} disabled={!ok} loading={act.isPending} onClick={save}>Tạo tài khoản</Btn>}>
      <div className="p-4">
        <Field label="Tên"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Ví dụ: Nguyễn Văn Lan" /></Field>
        <Field label="Email"><input className="input" type="email" inputMode="email" autoCapitalize="off" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="lan@gmail.com" /></Field>
        <Field label="Vai trò" hint={ROLE[f.role]?.[1]}><Select label="Chọn vai trò" value={f.role} onChange={(v) => setF({ ...f, role: v })} options={roleOpts(me)} /></Field>
        <PwField value={f.pw} set={(pw) => setF({ ...f, pw })} />
      </div>
    </Sheet>
  );
}

function EditSheet({ u, me, onClose, done }: { u: U; me: { id: string; role: string }; onClose: () => void; done: (pw?: string) => void }) {
  const { say } = useTg();
  const act = useAdmAction("users", { refresh: ["users", "api:boot"] });
  const [name, setName] = useState(u.name);
  const [role, setRole] = useState(u.role);
  const [pw, setPw] = useState<string | null>(null);
  const self = u.id === me.id;
  const locked = u.role === "owner" && me.role !== "owner";
  const active = u.status === "active";
  const dirty = name.trim() !== u.name || role !== u.role;
  const busy = act.isPending;
  const save = () => {
    if (!dirty || busy || !name.trim() || locked) return;
    act.mutate({ form: { intent: "update", id: u.id, name: name.trim(), role } }, { onSuccess: () => { say("Đã lưu"); done(); } });
  };
  const toggle = async () => {
    if (active && !(await confirmTg(`Khoá tài khoản ${u.email}? Người này sẽ bị đăng xuất.`))) return;
    act.mutate({ form: { intent: "toggle", id: u.id, role: u.role, name: u.name } }, { onSuccess: () => { say(active ? "Đã khoá tài khoản" : "Đã mở khoá"); done(); } });
  };
  const reset = async () => {
    if (!pwOk(pw ?? "")) return;
    if (!(await confirmTg(`Đặt lại mật khẩu cho ${u.email}? Người này sẽ bị đăng xuất.`))) return;
    const p = pw as string;
    act.mutate({ form: { intent: "reset", id: u.id, role: u.role, name: u.name, password: p } }, { onSuccess: () => { say("Đã đặt lại mật khẩu"); done(p); } });
  };

  if (pw !== null) {
    return (
      <Sheet open onClose={() => setPw(null)} title="Đặt lại mật khẩu" footer={<Btn kind="primary" full icon={KeyRound} disabled={!pwOk(pw)} loading={busy} onClick={() => void reset()}>Đặt lại mật khẩu</Btn>}>
        <div className="p-4">
          <p className="mb-3 text-[13px] text-muted">Mật khẩu mới cho {u.email}. Người này sẽ bị đăng xuất.</p>
          <PwField label="Mật khẩu mới" value={pw} set={setPw} />
        </div>
      </Sheet>
    );
  }
  return (
    <Sheet open onClose={onClose} title={u.name} footer={!locked && <Btn kind="primary" full disabled={!dirty || !name.trim()} loading={busy} onClick={save}>Lưu thay đổi</Btn>}>
      <div className="p-4">
        <Card className="mb-3 !bg-fill text-[13px] leading-relaxed text-muted">
          <div className="truncate">{u.email}</div>
          <div>{active ? "Đang dùng" : "Đã khoá"} · Tạo {fmtDateTime(u.created_at)}</div>
          <div>Đăng nhập gần nhất: {fmtDateTime(u.last_login_at, "chưa lần nào")}</div>
        </Card>
        {locked && <Note>Chỉ chủ site mới sửa được tài khoản này.</Note>}
        <Field label="Tên hiển thị"><input className="input" value={name} disabled={locked} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Vai trò" hint={self ? "Bạn không thể tự đổi vai trò của mình." : ROLE[role]?.[1]}>
          <Select label="Chọn vai trò" value={role} onChange={setRole} options={roleOpts(me.role, u.role)} disabled={locked || self} />
        </Field>
        {!self && !locked && (
          <div className="grid grid-cols-2 gap-2">
            <Btn kind={active ? "danger" : "plain"} icon={active ? Lock : LockOpen} disabled={busy} onClick={() => void toggle()}>{active ? "Khoá" : "Mở khoá"}</Btn>
            <Btn icon={KeyRound} disabled={busy} onClick={() => setPw(genPassword())}>Đổi mật khẩu</Btn>
          </div>
        )}
      </div>
    </Sheet>
  );
}
