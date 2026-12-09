// /admin/tg/inbox — Hộp thư: thư đến / đã gửi / thư rác và khách mới
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { Ban, Check, CheckCheck, ChevronRight, Inbox, ListChecks, Mail, MailOpen, Trash2, Users } from "lucide-react";
import { fmtDateTime } from "~/lib/time";
import { confirmTg, haptic, to, useAdmAction, useAdmQuery } from "~/components/tg/core";
import { Btn, List, QueryView, Row, Screen, Seg, SearchBox, SkRows, useSearch } from "~/components/tg/ui";

export type Msg = { id: string; direction: "in" | "out"; contact_id: string | null; contact: string | null; from_addr: string; to_addr: string; subject: string; text_body: string; status: string; error: string | null; is_read: number; created_at: number };
type InboxData = { box: string; q: string; msgs: Msg[]; unread: number; failed: number; from: string; canWrite: boolean };
type Lead = { id: string; name: string; email: string | null; phone: string | null; company: string | null; stage: string; updated_at: number };
type Box = "in" | "out" | "spam";
type View = "mail" | "leads";

const STAGES: Record<string, string> = { lead: "Tiềm năng", contacted: "Đã liên hệ", qualified: "Quan tâm thật", customer: "Khách hàng", churned: "Đã rời" };
const EMPTY: Record<Box, string> = { in: "Hộp thư trống.", out: "Chưa có thư đã gửi.", spam: "Không có thư rác." };

export default function InboxScreen() {
  const [sp, setSp] = useSearchParams();
  const view: View = sp.get("view") === "leads" ? "leads" : "mail";
  const setView = (v: View) => setSp((p) => { const n = new URLSearchParams(p); if (v === "leads") n.set("view", "leads"); else n.delete("view"); return n; }, { replace: true });
  // số thư chưa đọc hiện trên tab (cùng khoá với danh sách thư đến nên không tải thêm)
  const counts = useAdmQuery<InboxData>("inbox", { query: { box: "in", q: "" } });
  return (
    <Screen title="Hộp thư">
      <Seg<View> value={view} onChange={setView}
        options={[{ value: "mail", label: "Thư", count: counts.data?.unread || undefined }, { value: "leads", label: "Khách mới" }]} />
      {view === "mail" ? <MailTab /> : <Leads />}
    </Screen>
  );
}

function Leads() {
  const q = useAdmQuery<{ contacts: Lead[] }>("crm");
  return (
    <QueryView q={q} skeleton={<SkRows n={6} media />} empty={{ when: (d) => !d.contacts.length, icon: Users, text: "Chưa có khách nào. Người để lại thông tin trên website sẽ hiện ở đây." }}>
      {(d) => (
        <>
          <List>
            {d.contacts.slice(0, 30).map((c) => (
              <Row key={c.id} to={to("crm", c.id)} title={c.name}
                sub={[c.company, c.phone, c.email].filter(Boolean).join(" · ") || "Chưa có thông tin liên lạc"}
                media={<span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent/15 text-[15px] font-semibold text-accent">{(c.name.trim()[0] ?? "?").toUpperCase()}</span>}
                right={<span className="grid justify-items-end gap-0.5"><span>{STAGES[c.stage] ?? c.stage}</span><span className="text-[12px]">{fmtDateTime(c.updated_at)}</span></span>} />
            ))}
          </List>
          <Link to={to("crm")} className="mt-3 flex min-h-11 items-center justify-center rounded-xl bg-paper text-[15px] font-semibold text-[var(--link)]">Xem tất cả khách</Link>
        </>
      )}
    </QueryView>
  );
}

function MailTab() {
  const [sp, setSp] = useSearchParams();
  const box: Box = sp.get("box") === "out" ? "out" : sp.get("box") === "spam" ? "spam" : "in";
  const [text, dq, setText] = useSearch(sp.get("q") ?? "");
  const [picked, setPicked] = useState<Set<string> | null>(null);

  useEffect(() => {
    setSp((p) => { if ((p.get("q") ?? "") === dq) return p; const n = new URLSearchParams(p); if (dq) n.set("q", dq); else n.delete("q"); return n; }, { replace: true });
  }, [dq, setSp]);
  const setBox = (b: Box) => { setPicked(null); setSp((p) => { const n = new URLSearchParams(p); if (b === "in") n.delete("box"); else n.set("box", b); return n; }, { replace: true }); };

  const q = useAdmQuery<InboxData>("inbox", { query: { box, q: dq } });
  const act = useAdmAction<{ message?: string }>("inbox", { refresh: ["inbox", "api:boot", "dashboard"], ok: (r) => r.data?.message ?? "Đã xong" });
  const d = q.data;
  const ids = [...(picked ?? [])];
  const bulk = (action: string) => act.mutate({ form: { intent: "bulk", action, ids } }, { onSuccess: () => setPicked(null) });
  const toggle = (id: string) => setPicked((s) => { const n = new Set(s ?? []); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const label = (b: Box) => (b === "in" ? "Thư đến" : b === "out" ? "Đã gửi" : "Thư rác");

  return (
    <>
      <SearchBox value={text} onChange={setText} placeholder="Tìm theo tên, địa chỉ hoặc tiêu đề" />
      <Seg<Box> value={box} onChange={setBox}
        options={(["in", "out", "spam"] as const).map((b) => ({ value: b, label: label(b), count: b === "in" ? d?.unread || undefined : b === "out" ? d?.failed || undefined : undefined }))} />
      {d?.canWrite && (
        <div className="mb-3 flex items-center justify-between gap-2">
          <Btn icon={ListChecks} onClick={() => setPicked(picked ? null : new Set())}>{picked ? "Xong chọn" : "Chọn nhiều"}</Btn>
          {box === "in" && d.unread > 0 && !picked && <Btn icon={CheckCheck} loading={act.isPending} onClick={() => act.mutate({ form: { intent: "readAll" } })}>Đọc hết</Btn>}
        </div>
      )}
      <QueryView q={q} skeleton={<SkRows n={7} />} empty={{ when: (x) => !x.msgs.length, icon: Inbox, text: dq ? "Không tìm thấy thư nào." : EMPTY[box] }}>
        {(x) => (
          <List className={picked ? "mb-24" : ""}>
            {x.msgs.map((m) => <MailRow key={m.id} m={m} picking={!!picked} on={picked?.has(m.id) ?? false} onToggle={() => toggle(m.id)} />)}
          </List>
        )}
      </QueryView>
      {picked && (
        <div role="toolbar" aria-label="Thao tác với thư đã chọn" className="fixed inset-x-0 bottom-[var(--tabbar-h,64px)] z-20 flex items-center gap-1.5 border-t border-line bg-paper px-3 py-2">
          <span className="min-w-0 flex-1 truncate text-[14px] font-medium">Đã chọn {ids.length}</span>
          <Btn icon={MailOpen} disabled={!ids.length} loading={act.isPending} onClick={() => bulk("read")} className="px-2.5">Đọc</Btn>
          <Btn icon={Mail} disabled={!ids.length} loading={act.isPending} onClick={() => bulk("unread")} className="px-2.5">Chưa</Btn>
          {box === "in" && <Btn icon={Ban} disabled={!ids.length} loading={act.isPending} onClick={() => bulk("spam")} className="px-2.5">Rác</Btn>}
          <Btn kind="danger" icon={Trash2} disabled={!ids.length} loading={act.isPending} className="px-2.5"
            onClick={async () => { if (await confirmTg(`Xoá ${ids.length} thư đã chọn?`)) bulk("delete"); }}>Xoá</Btn>
        </div>
      )}
    </>
  );
}

function MailRow({ m, picking, on, onToggle }: { m: Msg; picking: boolean; on: boolean; onToggle: () => void }) {
  const unread = m.direction === "in" && !m.is_read;
  const who = m.direction === "in" ? (m.contact ?? m.from_addr) : `Tới ${m.to_addr}`;
  const body = (
    <>
      {picking && (
        <span aria-label={on ? "Đã chọn" : "Chưa chọn"} className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-full border-2 ${on ? "border-accent bg-accent text-[var(--accent-ink)]" : "border-muted"}`}>{on && <Check size={14} />}</span>
      )}
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          {unread && <span className="size-2 shrink-0 rounded-full bg-accent" aria-label="Chưa đọc" />}
          <span className={`min-w-0 flex-1 truncate text-[15px] ${unread ? "font-semibold" : "font-medium"}`}>{who}</span>
          <span className="shrink-0 text-[12px] text-muted">{fmtDateTime(m.created_at)}</span>
        </span>
        <span className={`block truncate text-[14px] ${unread ? "font-semibold" : ""}`}>{m.subject || "(không tiêu đề)"}</span>
        <span className={`block truncate text-[13px] ${m.status === "failed" ? "text-danger" : "text-muted"}`}>
          {m.status === "failed" ? `Gửi lỗi: ${m.error ?? ""}` : m.text_body.replace(/\s+/g, " ").slice(0, 120)}
        </span>
      </span>
      {!picking && <ChevronRight size={17} className="shrink-0 text-muted/70" />}
    </>
  );
  const cls = "flex min-h-[68px] w-full items-start gap-3 px-3.5 py-2.5 text-left active:bg-fill";
  if (picking) return <button type="button" className={cls} onClick={() => { haptic("tap"); onToggle(); }}>{body}</button>;
  return <Link to={to("inbox", m.id)} className={cls} onClick={() => haptic("tap")}>{body}</Link>;
}
