// Tab "Hộp thư": thư đến/đi/rác (loader + action của web "inbox") và khách mới (loader "crm").
// Trả lời thư: gọi thẳng intent "reply" của inbox. Hồ sơ khách mở ngay trong tab này (ContactDetail dùng chung với CRM),
// không cần sessionStorage; "Xem tất cả khách" mới chuyển sang phân hệ CRM bằng open("crm").
import { useCallback, useEffect, useState } from "react";
import { Ban, Check, CheckCheck, ChevronRight, Inbox, ListChecks, Mail, MailOpen, Search, Send, Trash2, UserRound, Users } from "lucide-react";
import { fmtDateTime } from "~/lib/time";
import { Empty, ErrorState, Head, Primary, SkRows, confirmTg, haptic, useApp, useLoad, useMainButton } from "../kit";
import { ContactDetail, ContactRow, type CrmRow, PX_CSS, useStableAdm } from "./crm";

type Msg = { id: string; direction: "in" | "out"; contact_id: string | null; contact: string | null; from_addr: string; to_addr: string; subject: string; text_body: string; status: string; error: string | null; is_read: number; created_at: number };
type InboxData = { box: string; msgs: Msg[]; unread: number; failed: number; from: string; canWrite: boolean };
type Box = "in" | "out" | "spam";

export function People() {
  const [view, setView] = useState<"mail" | "leads">("mail");
  const [msg, setMsg] = useState<Msg | null>(null);
  const [contact, setContact] = useState<string | null>(null);

  if (contact) return <ContactDetail id={contact} onBack={() => setContact(null)} />;
  if (msg) return <MsgView msg={msg} onBack={() => setMsg(null)} onContact={setContact} />;
  return (
    <>
      <style>{PX_CSS}</style>
      <h1 className="title">Hộp thư</h1>
      <div className="seg" role="tablist">
        <button role="tab" aria-selected={view === "mail"} className={view === "mail" ? "on" : ""} onClick={() => { haptic("tap"); setView("mail"); }}><Inbox size={16} /> Thư</button>
        <button role="tab" aria-selected={view === "leads"} className={view === "leads" ? "on" : ""} onClick={() => { haptic("tap"); setView("leads"); }}><Users size={16} /> Khách mới</button>
      </div>
      {view === "mail" ? <MailList onOpen={setMsg} /> : <NewLeads onOpen={setContact} />}
    </>
  );
}

// ───────── Khách mới ─────────
function NewLeads({ onOpen }: { onOpen: (id: string) => void }) {
  const adm = useStableAdm();
  const { open } = useApp();
  const fn = useCallback(() => adm<{ contacts: CrmRow[] }>("crm").then((r) => r.data), [adm]);
  const l = useLoad(fn);
  if (l.loading && !l.data) return <SkRows n={5} />;
  if (l.error && !l.data) return <ErrorState text={l.error} retry={l.reload} />;
  const items = (l.data?.contacts ?? []).slice(0, 30);
  if (!items.length) return <Empty icon={Users} text="Chưa có khách nào. Người để lại thông tin trên website sẽ hiện ở đây." />;
  return (
    <>
      <div className="list">{items.map((c) => <ContactRow key={c.id} c={c} onClick={() => onOpen(c.id)} />)}</div>
      <button className="ghost" style={{ width: "100%", marginTop: 12 }} onClick={() => open("crm")}><UserRound size={16} /> Xem tất cả khách</button>
    </>
  );
}

// ───────── Danh sách thư ─────────
function MailList({ onOpen }: { onOpen: (m: Msg) => void }) {
  const adm = useStableAdm();
  const { say } = useApp();
  const [box, setBox] = useState<Box>("in");
  const [q, setQ] = useState("");
  const [dq, setDq] = useState("");
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { const t = setTimeout(() => setDq(q.trim()), 300); return () => clearTimeout(t); }, [q]);
  const fn = useCallback(() => adm<InboxData>("inbox", { query: { box, q: dq } }).then((r) => r.data), [adm, box, dq]);
  const l = useLoad(fn);
  const d = l.data;

  const run = async (form: Record<string, string | string[]>, ok: string): Promise<void> => {
    setBusy(true);
    try { await adm("inbox", { form }); haptic("ok"); say(ok); setPicked(null); l.reload(); }
    catch (e) { say((e as Error).message, "error", () => void run(form, ok)); }
    finally { setBusy(false); }
  };
  const toggle = (id: string) => setPicked((s) => { const n = new Set(s ?? []); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const ids = [...(picked ?? [])];
  const bulk = (action: string, ok: string) => void run({ intent: "bulk", action, ids }, ok);

  const label = (b: Box) => (b === "in" ? `Thư đến${d && d.unread ? ` (${d.unread})` : ""}` : b === "out" ? `Đã gửi${d && d.failed ? ` · ${d.failed} lỗi` : ""}` : "Thư rác");
  return (
    <>
      <div className="search" style={{ marginBottom: 10 }}><Search size={16} /><input type="search" enterKeyHint="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm thư…" aria-label="Tìm thư" /></div>
      <div className="chips tight" style={{ paddingBottom: 8 }}>
        {(["in", "out", "spam"] as const).map((b) => <button key={b} className={box === b ? "on" : ""} onClick={() => { haptic("tap"); setBox(b); setPicked(null); }}>{label(b)}</button>)}
      </div>
      {d?.canWrite && (
        <div className="inrow between" style={{ marginBottom: 8 }}>
          <button className="pill" style={{ minHeight: 44 }} onClick={() => setPicked(picked ? null : new Set())}><ListChecks size={15} /> {picked ? "Xong chọn" : "Chọn nhiều"}</button>
          {d.unread > 0 && box === "in" && <button className="pill" style={{ minHeight: 44 }} disabled={busy} onClick={() => void run({ intent: "readAll" }, "Đã đánh dấu tất cả đã đọc")}><CheckCheck size={15} /> Đọc hết</button>}
        </div>
      )}
      {l.loading && !d ? <SkRows n={6} /> : l.error && !d ? <ErrorState text={l.error} retry={l.reload} /> : d && (
        !d.msgs.length ? <Empty icon={Inbox} text={dq ? "Không tìm thấy thư nào." : box === "in" ? "Hộp thư trống." : box === "out" ? "Chưa có thư đã gửi." : "Không có thư rác."} /> : (
          <div className={`list ${l.loading ? "dim" : ""}`}>
            {d.msgs.map((m) => {
              const on = picked?.has(m.id) ?? false;
              return (
                <button key={m.id} className="px-row" style={{ alignItems: "flex-start" }} onClick={() => { haptic("tap"); if (picked) toggle(m.id); else onOpen(m); }}>
                  {picked && <span className={`check ${on ? "on" : ""}`} style={{ width: 24, height: 24, borderRadius: "50%", border: "2px solid var(--hint)", flex: "none", display: "grid", placeItems: "center", background: on ? "var(--acc)" : "none", borderColor: on ? "var(--acc)" : undefined, color: "var(--acctx)", marginTop: 4 }} aria-label={on ? "Đã chọn" : "Chưa chọn"}>{on && <Check size={14} />}</span>}
                  <span className="grow">
                    <span className="inrow between">
                      <span className="inrow nowrap">{m.direction === "in" && !m.is_read && <i className="udot" aria-label="Chưa đọc" />}<b className={m.is_read || m.direction === "out" ? "" : "unread"} style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.direction === "in" ? (m.contact ?? m.from_addr) : `Tới ${m.to_addr}`}</b></span>
                      <small className="hint nw">{fmtDateTime(m.created_at)}</small>
                    </span>
                    <span style={{ fontWeight: m.is_read ? 400 : 600 }} className="clamp">{m.subject || "(không tiêu đề)"}</span>
                    <small className={m.status === "failed" ? "late" : "hint"} style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.status === "failed" ? `Gửi lỗi: ${m.error ?? ""}` : m.text_body.replace(/\s+/g, " ").slice(0, 120)}</small>
                  </span>
                  {!picked && <ChevronRight size={16} className="hint" style={{ marginTop: 4 }} />}
                </button>
              );
            })}
          </div>
        )
      )}
      {picked && (
        <div className="px-bar" role="toolbar" aria-label="Thao tác với thư đã chọn">
          <span className="grow small" style={{ justifyContent: "center" }}>Đã chọn {ids.length}</span>
          <button className="ghost" disabled={!ids.length || busy} onClick={() => bulk("read", "Đã đánh dấu đã đọc")}><MailOpen size={15} /> Đọc</button>
          <button className="ghost" disabled={!ids.length || busy} onClick={() => bulk("unread", "Đã đánh dấu chưa đọc")}><Mail size={15} /> Chưa</button>
          {box === "in" && <button className="ghost" disabled={!ids.length || busy} onClick={() => bulk("spam", "Đã chuyển vào thư rác")}><Ban size={15} /> Rác</button>}
          <button className="ghost px-danger" disabled={!ids.length || busy} title="Xoá thư đã chọn" aria-label="Xoá thư đã chọn" onClick={async () => { if (await confirmTg(`Xoá ${ids.length} thư đã chọn?`)) bulk("delete", "Đã xoá thư"); }}><Trash2 size={15} /> Xoá</button>
        </div>
      )}
    </>
  );
}

// ───────── Xem thư + trả lời ─────────
function MsgView({ msg, onBack, onContact }: { msg: Msg; onBack: () => void; onContact: (id: string) => void }) {
  const adm = useStableAdm();
  const { say } = useApp();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [canWrite, setCanWrite] = useState(true);
  const canReply = msg.direction === "in" && msg.status !== "spam" && canWrite;

  // Mở thư chưa đọc → đánh dấu đã đọc (lỗi thì bỏ qua). Đồng thời lấy quyền ghi từ loader.
  useEffect(() => {
    if (msg.direction === "in" && !msg.is_read) void adm("inbox", { form: { intent: "read", id: msg.id } }).catch(() => undefined);
    void adm<InboxData>("inbox", { query: { box: "in" } }).then((r) => setCanWrite(r.data.canWrite)).catch(() => undefined);
  }, [adm, msg.id, msg.direction, msg.is_read]);

  const run = async (form: Record<string, string>, ok: string, back = true): Promise<boolean> => {
    setBusy(true);
    try { await adm("inbox", { form: { id: msg.id, ...form } }); haptic("ok"); say(ok); if (back) onBack(); return true; }
    catch (e) { say((e as Error).message, "error", () => void run(form, ok, back)); return false; }
    finally { setBusy(false); }
  };
  const reply = async (): Promise<void> => { if (text.trim() && !busy && (await run({ intent: "reply", text: text.trim() }, "Đã gửi trả lời", false))) setText(""); };
  const native = useMainButton({ text: "Gửi trả lời", enabled: !!text.trim(), loading: busy, onClick: () => void reply(), visible: canReply && !!text.trim() });
  const remove = async (): Promise<void> => { if (await confirmTg("Xoá thư này?")) await run({ intent: "delete" }, "Đã xoá thư"); };

  return (
    <>
      <style>{PX_CSS}</style>
      <Head title={msg.direction === "in" ? "Thư đến" : "Thư đã gửi"} back={onBack} />
      <div className="card">
        <b style={{ fontSize: 17 }}>{msg.subject || "(không tiêu đề)"}</b>
        {msg.status === "failed" && <small className="late">Gửi lỗi: {msg.error}</small>}
        <small className="hint">{msg.direction === "in" ? <>Từ <b>{msg.from_addr}</b> tới {msg.to_addr}</> : <>Gửi tới <b>{msg.to_addr}</b></>} · {fmtDateTime(msg.created_at)}</small>
        {msg.contact_id && <button className="ghost" onClick={() => onContact(msg.contact_id as string)}><UserRound size={16} /> Hồ sơ khách{msg.contact ? `: ${msg.contact}` : ""}</button>}
        <div className="px-bubble"><p className="px-pre">{msg.text_body || "(trống)"}</p></div>
      </div>
      {canWrite && (
        <div className="actions">
          {msg.direction === "in" && <button className="ghost" disabled={busy} onClick={() => void run({ intent: "unread" }, "Đã đánh dấu chưa đọc")}><Mail size={16} /> Chưa đọc</button>}
          {msg.direction === "in" && <button className="ghost" disabled={busy} onClick={() => void run({ intent: msg.status === "spam" ? "not-spam" : "spam" }, msg.status === "spam" ? "Đã đưa về hộp thư" : "Đã chuyển vào thư rác")}><Ban size={16} /> {msg.status === "spam" ? "Không phải rác" : "Đánh dấu rác"}</button>}
          <button className="ghost px-danger" disabled={busy} onClick={() => void remove()}><Trash2 size={16} /> Xoá</button>
        </div>
      )}
      {canReply && (
        <>
          <h2>Trả lời {msg.from_addr}</h2>
          <div className="card">
            <textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder="Ví dụ: Cảm ơn bạn, mình sẽ liên hệ lại sớm." aria-label="Nội dung trả lời" />
            <Primary native={native} text="Gửi trả lời" icon={<Send size={16} />} disabled={!text.trim()} loading={busy} onClick={() => void reply()} />
          </div>
        </>
      )}
    </>
  );
}
