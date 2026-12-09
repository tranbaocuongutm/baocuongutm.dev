// /admin/tg/crm/:id — Chi tiết khách: sửa, giai đoạn, phụ trách, hoạt động, việc, đơn hàng, email, AI, xoá
import { useState, type ReactNode } from "react";
import { useNavigate, useParams } from "react-router";
import { Briefcase, Check, Mail, Pencil, Phone, Plus, Send, Sparkles, Trash2 } from "lucide-react";
import { fmtDateTime, maskDateTime, nowTs, parseVN } from "~/lib/time";
import { confirmTg, haptic, to, useAdmAction, useAdmQuery, useTg } from "~/components/tg/core";
import { Badge, Btn, Card, Field, Group, List, QueryView, Row, Screen, Sk, SkRows } from "~/components/tg/ui";
import {
  Avatar, DEAL_STAGES, FormSheet, KINDS, PickField, PickSheet, SOURCE_LABEL, STAGES, opts, vnd,
  type Contact, type Detail,
} from "~/components/tg/parts/crm";

const REFRESH = ["contact", "crm", "inbox", "api:boot"];
type SheetKey = null | "stage" | "owner" | "edit" | "email" | "activity" | "deal";

function Skeleton() {
  return (
    <div aria-busy="true">
      <div className="mb-4 rounded-[14px] bg-paper p-3.5"><div className="flex items-center gap-3"><Sk h={48} w={48} r={24} /><div className="grid flex-1 gap-2"><Sk h={16} w="60%" /><Sk h={12} w="35%" /></div></div><div className="mt-3 flex gap-2"><Sk h={44} r={12} /><Sk h={44} r={12} /></div></div>
      <SkRows n={6} />
    </div>
  );
}

/** Dòng thông tin: nhãn bên trái, giá trị bên phải; có href thì bấm được (gọi, gửi email) */
function Kv({ label, value, href, onClick, chevron }: { label: string; value: ReactNode; href?: string; onClick?: () => void; chevron?: boolean }) {
  const cls = "flex min-h-12 w-full items-center justify-between gap-3 px-3.5 py-2 text-left";
  const body = (
    <>
      <span className="shrink-0 text-[13px] text-muted">{label}</span>
      <span className={"min-w-0 break-words text-right text-[15px] font-medium " + (href ? "text-[var(--link)]" : "")}>{value}{chevron && <span className="ml-1 text-muted">›</span>}</span>
    </>
  );
  if (href) return <a href={href} className={cls + " active:bg-fill"}>{body}</a>;
  if (onClick) return <button type="button" onClick={() => { haptic("tap"); onClick(); }} className={cls + " active:bg-fill"}>{body}</button>;
  return <div className={cls}>{body}</div>;
}

const linkBtn = "inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-fill px-3 text-[15px] font-semibold text-[var(--link)] active:opacity-70";

export default function ContactScreen() {
  const { id = "" } = useParams();
  const nav = useNavigate();
  const { say } = useTg();
  const q = useAdmQuery<Detail>("contact", { params: { id } });
  const [sheet, setSheet] = useState<SheetKey>(null);
  const [draft, setDraft] = useState("");

  const act = useAdmAction("contact", { refresh: REFRESH });
  const dealMove = useAdmAction("crm", { refresh: REFRESH, ok: "Đã đổi giai đoạn" });
  const ai = useAdmAction<{ text: string }>("ai", { refresh: [] });
  const [dealPick, setDealPick] = useState<{ id: string; stage: string } | null>(null);
  const [aiBusy, setAiBusy] = useState<"" | "sum" | "reply">("");

  const send = (form: Record<string, string>, ok?: string) =>
    act.mutateAsync({ params: { id }, form }).then((r) => { if (ok) say(ok, "ok"); return r; }).catch(() => null);

  return (
    <Screen title={q.data?.c.name ?? "Khách hàng"} back
      right={q.data?.canWrite ? <button type="button" aria-label="Sửa thông tin" onClick={() => setSheet("edit")} className="grid size-11 place-items-center rounded-full text-[var(--link)] active:bg-fill"><Pencil size={20} /></button> : undefined}>
      <QueryView q={q} skeleton={<Skeleton />}>
        {(d) => {
          const { c, deals, acts, users, mails, emailOn, canWrite, canAi } = d;
          const owner = users.find((u) => u.id === c.owner_id)?.name;
          const canMail = emailOn && canWrite && !!c.email;
          const lastIn = mails.find((m) => m.direction === "in");
          const subject0 = lastIn ? (lastIn.subject.startsWith("Re:") ? lastIn.subject : "Re: " + lastIn.subject) : "";
          const full = (p: Record<string, string>): Record<string, string> => ({ intent: "update", name: c.name, email: c.email ?? "", phone: c.phone ?? "", company: c.company ?? "", source: c.source, stage: c.stage, tags: c.tags.join(", "), owner_id: c.owner_id ?? "", notes: c.notes ?? "", ...p });
          const history = () => [
            "Tên: " + c.name + (c.company ? " (" + c.company + ")" : "") + "; nguồn: " + c.source + "; giai đoạn: " + c.stage,
            c.notes ? "Ghi chú: " + c.notes : "",
            "Đơn hàng: " + (deals.map((x) => x.title + " " + vnd(x.value) + " [" + x.stage + "]").join("; ") || "chưa có"),
            "Lịch sử:", ...acts.slice(0, 20).map((a) => "- " + fmtDateTime(a.created_at) + " [" + a.kind + "] " + a.content),
          ].filter(Boolean).join("\n");
          const runAi = async (task: "crm_summary" | "crm_reply") => {
            setAiBusy(task === "crm_summary" ? "sum" : "reply");
            try {
              const r = await ai.mutateAsync({ params: { task }, json: task === "crm_reply" ? { lang: "vi", text: history() } : { text: history() }, ms: 90000 });
              const text = r.data?.text ?? "";
              if (!text) return;
              if (task === "crm_summary") { if (canWrite) await send({ intent: "ai-summary", summary: text }, "Đã lưu tóm tắt"); }
              else { setDraft(text); setSheet("email"); }
            } catch { /* thông báo lỗi đã hiện */ } finally { setAiBusy(""); }
          };
          const remove = async () => {
            if (!(await confirmTg("Xoá khách “" + c.name + "” cùng toàn bộ lịch sử? Không hoàn tác được."))) return;
            const r = await send({ intent: "delete" }, "Đã xoá khách");
            if (r) nav(to("crm"), { replace: true });
          };
          return (
            <>
              <Card className="mb-4">
                <div className="flex items-center gap-3">
                  <Avatar name={c.name} size={48} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[17px] font-bold">{c.name}</div>
                    {c.company && <div className="truncate text-[13px] text-muted">{c.company}</div>}
                  </div>
                  <Badge tone="accent">{STAGES[c.stage] ?? c.stage}</Badge>
                </div>
                {(c.phone || c.email) && (
                  <div className="mt-3 flex gap-2">
                    {c.phone && <a className={linkBtn} href={"tel:" + c.phone}><Phone size={17} />Gọi</a>}
                    {c.email && <a className={linkBtn} href={"mailto:" + c.email}><Mail size={17} />Email</a>}
                    {canMail && <button type="button" className={linkBtn} onClick={() => { setDraft(""); setSheet("email"); }}><Send size={17} />Soạn thư</button>}
                  </div>
                )}
              </Card>

              <List className="mb-5">
                <Kv label="Giai đoạn" value={STAGES[c.stage] ?? c.stage} chevron={canWrite} onClick={canWrite ? () => setSheet("stage") : undefined} />
                <Kv label="Phụ trách" value={owner ?? "Chưa giao"} chevron={canWrite} onClick={canWrite ? () => setSheet("owner") : undefined} />
                <Kv label="Điện thoại" value={c.phone ?? "—"} href={c.phone ? "tel:" + c.phone : undefined} />
                <Kv label="Email" value={c.email ?? "—"} href={c.email ? "mailto:" + c.email : undefined} />
                <Kv label="Biết đến từ" value={SOURCE_LABEL[c.source] ?? c.source} />
                {c.tags.length > 0 && <Kv label="Nhãn" value={c.tags.join(", ")} />}
                <Kv label="Ngày tạo" value={fmtDateTime(c.created_at)} />
                <Kv label="Sửa lần cuối" value={fmtDateTime(c.updated_at)} />
              </List>

              {c.notes && <Group title="Ghi chú"><Card><p className="whitespace-pre-wrap break-words text-[15px]">{c.notes}</p></Card></Group>}

              {canAi && (
                <Group title="Trợ lý viết giúp">
                  <Card>
                    {c.ai_summary ? <p className="whitespace-pre-wrap break-words text-[14px]">{c.ai_summary}</p> : <p className="text-[13px] text-muted">Chưa có tóm tắt về khách này.</p>}
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Btn icon={Sparkles} loading={aiBusy === "sum"} disabled={!!aiBusy} onClick={() => void runAi("crm_summary")}>Tóm tắt khách</Btn>
                      <Btn icon={Sparkles} loading={aiBusy === "reply"} disabled={!!aiBusy} onClick={() => void runAi("crm_reply")}>Soạn tin trả lời</Btn>
                    </div>
                    {aiBusy && <p className="mt-2 animate-pulse text-[13px] text-muted">Đang viết…</p>}
                  </Card>
                </Group>
              )}

              <Group title={"Đơn hàng (" + deals.length + ")"} right={canWrite ? <AddLink onClick={() => setSheet("deal")} /> : undefined}>
                {deals.length ? (
                  <List>
                    {deals.map((x) => (
                      <Row key={x.id} icon={Briefcase} title={x.title} sub={vnd(x.value)} right={<Badge tone="accent">{DEAL_STAGES[x.stage] ?? x.stage}</Badge>}
                        onClick={canWrite ? () => setDealPick({ id: x.id, stage: x.stage }) : undefined} chevron={canWrite} />
                    ))}
                  </List>
                ) : <p className="px-1 text-[13px] text-muted">Chưa có đơn hàng nào.</p>}
              </Group>

              {emailOn && (
                <Group title="Thư qua lại" right={canMail ? <AddLink label="Soạn" onClick={() => { setDraft(""); setSheet("email"); }} /> : undefined}>
                  {!c.email && <p className="px-1 text-[13px] text-muted">Khách chưa có địa chỉ email.</p>}
                  {mails.length > 0 && (
                    <div className="grid gap-2">
                      {mails.map((m) => (
                        <div key={m.id} className={"min-w-0 rounded-xl p-3 text-[14px] " + (m.direction === "in" ? "bg-paper" : "ml-6 bg-accent/10")}>
                          <div className="flex flex-wrap gap-x-2 text-[12px] text-muted">
                            <span>{m.direction === "in" ? "Khách gửi" : "Đã gửi"}</span>
                            {m.status === "failed" && <span className="text-danger">gửi không được</span>}
                            <span className="ml-auto">{fmtDateTime(m.created_at)}</span>
                          </div>
                          <div className="break-words font-semibold">{m.subject}</div>
                          <p className="line-clamp-4 whitespace-pre-wrap break-words text-muted">{m.text_body}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </Group>
              )}

              <Group title={"Lịch sử chăm sóc (" + acts.length + ")"} right={canWrite ? <AddLink onClick={() => setSheet("activity")} /> : undefined}>
                {acts.length ? (
                  <List>
                    {acts.map((a) => {
                      const late = a.kind === "task" && !a.done && !!a.due_at && a.due_at < nowTs();
                      return (
                        <div key={a.id} className="flex min-h-[52px] items-start gap-2 px-3.5 py-2.5">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                              <Badge>{KINDS[a.kind] ?? a.kind}</Badge>
                              <span className="text-[12px] text-muted">{fmtDateTime(a.created_at)}{a.user ? " · " + a.user : ""}</span>
                            </div>
                            <p className={"mt-1 whitespace-pre-wrap break-words text-[14px] " + (a.kind === "task" && a.done ? "text-muted line-through" : "")}>{a.content}</p>
                            {a.due_at && <p className={"text-[12px] " + (late ? "font-semibold text-danger" : "text-muted")}>Hạn: {fmtDateTime(a.due_at)}</p>}
                          </div>
                          {a.kind === "task" && canWrite && (
                            <button type="button" aria-label={a.done ? "Mở lại việc" : "Đánh dấu đã xong"} disabled={act.isPending}
                              onClick={() => void send({ intent: "toggle-task", aid: a.id })} className="-mr-2 grid size-11 shrink-0 place-items-center">
                              <span className={"grid size-6 place-items-center rounded-full border-2 " + (a.done ? "border-accent bg-accent text-[var(--accent-ink)]" : "border-muted")}>{a.done ? <Check size={14} /> : null}</span>
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </List>
                ) : <p className="px-1 text-[13px] text-muted">Chưa có ghi nhận nào.</p>}
              </Group>

              {canWrite && <Btn kind="danger" full icon={Trash2} onClick={() => void remove()} className="mt-2">Xoá khách</Btn>}

              {sheet === "stage" && <PickSheet title="Giai đoạn của khách" value={c.stage} options={opts(STAGES)} onClose={() => setSheet(null)}
                onPick={(v) => { setSheet(null); if (v !== c.stage) void send(full({ stage: v }), "Đã đổi giai đoạn"); }} />}
              {sheet === "owner" && <PickSheet title="Người phụ trách" value={c.owner_id ?? ""} options={[{ value: "", label: "Chưa giao" }, ...users.map((u) => ({ value: u.id, label: u.name }))]} onClose={() => setSheet(null)}
                onPick={(v) => { setSheet(null); if (v !== (c.owner_id ?? "")) void send(full({ owner_id: v }), "Đã đổi người phụ trách"); }} />}
              {dealPick && <PickSheet title="Chuyển đơn hàng sang" value={dealPick.stage} options={opts(DEAL_STAGES)} onClose={() => setDealPick(null)}
                onPick={(v) => { const x = dealPick; setDealPick(null); if (v !== x.stage) dealMove.mutate({ form: { intent: "deal-stage", id: x.id, stage: v } }); }} />}
              {sheet === "edit" && <EditSheet c={c} busy={act.isPending} onClose={() => setSheet(null)} save={async (p) => { if (await send(full(p), "Đã lưu")) setSheet(null); }} />}
              {sheet === "activity" && <ActivitySheet busy={act.isPending} onClose={() => setSheet(null)} save={async (p) => { if (await send({ intent: "activity", ...p }, "Đã thêm ghi nhận")) setSheet(null); }} />}
              {sheet === "deal" && <DealSheet busy={act.isPending} onClose={() => setSheet(null)} save={async (p) => { if (await send({ intent: "deal", ...p }, "Đã thêm đơn hàng")) setSheet(null); }} />}
              {sheet === "email" && <EmailSheet to={c.email ?? ""} canSend={canMail} subject0={subject0} text0={draft} busy={act.isPending} onClose={() => setSheet(null)} send={async (p) => { if (await send({ intent: "send-email", ...p }, "Đã gửi email")) setSheet(null); }} />}
            </>
          );
        }}
      </QueryView>
    </Screen>
  );
}

function AddLink({ onClick, label = "Thêm" }: { onClick: () => void; label?: string }) {
  return <button type="button" onClick={() => { haptic("tap"); onClick(); }} className="-mb-1 inline-flex min-h-11 items-center gap-1 px-1 text-[14px] font-semibold text-[var(--link)]"><Plus size={15} />{label}</button>;
}

function EditSheet({ c, busy, onClose, save }: { c: Contact; busy: boolean; onClose: () => void; save: (p: Record<string, string>) => Promise<void> }) {
  const [f, setF] = useState({ name: c.name, company: c.company ?? "", phone: c.phone ?? "", email: c.email ?? "", source: c.source, tags: c.tags.join(", "), notes: c.notes ?? "" });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((p) => ({ ...p, [k]: e.target.value }));
  const sources = opts(SOURCE_LABEL);
  if (!sources.some((o) => o.value === f.source)) sources.unshift({ value: f.source, label: f.source });
  const go = () => { if (f.name.trim() && !busy) void save(f); };
  return (
    <FormSheet title="Sửa thông tin" text="Lưu" enabled={!!f.name.trim()} loading={busy} onSubmit={go} onClose={onClose}>
      <Field label="Tên khách"><input className="input" value={f.name} onChange={set("name")} /></Field>
      <Field label="Công ty hoặc quán"><input className="input" value={f.company} onChange={set("company")} /></Field>
      <Field label="Số điện thoại"><input className="input" value={f.phone} onChange={set("phone")} type="tel" inputMode="tel" /></Field>
      <Field label="Email"><input className="input" value={f.email} onChange={set("email")} type="email" inputMode="email" autoCapitalize="none" /></Field>
      <PickField label="Khách biết đến từ đâu" value={f.source} options={sources} onChange={(v) => setF((p) => ({ ...p, source: v }))} />
      <Field label="Nhãn" hint="Cách nhau bằng dấu phẩy, ví dụ: khách quen, mua sỉ"><input className="input" value={f.tags} onChange={set("tags")} /></Field>
      <Field label="Ghi chú"><textarea className="input" rows={4} value={f.notes} onChange={set("notes")} /></Field>
    </FormSheet>
  );
}

function ActivitySheet({ busy, onClose, save }: { busy: boolean; onClose: () => void; save: (p: Record<string, string>) => Promise<void> }) {
  const [kind, setKind] = useState("note");
  const [content, setContent] = useState("");
  const [due, setDue] = useState("");
  const dueBad = due.length > 0 && (due.length < 16 || parseVN(due) === null);
  const ok = !!content.trim() && !dueBad;
  const go = () => { if (ok && !busy) void save({ kind, content: content.trim(), due_at: kind === "task" ? due : "" }); };
  return (
    <FormSheet title="Thêm ghi nhận" text="Thêm" enabled={ok} loading={busy} onSubmit={go} onClose={onClose}>
      <PickField label="Ghi lại việc gì" value={kind} options={opts(KINDS)} onChange={setKind} />
      <Field label="Nội dung"><textarea className="input" rows={4} value={content} onChange={(e) => setContent(e.target.value)} placeholder="Đã gọi, khách hẹn thứ Sáu" /></Field>
      {kind === "task" && (
        <Field label="Hạn làm (không bắt buộc)" hint="Giờ Việt Nam">
          <input className={"input font-mono tabular-nums " + (dueBad ? "!border-danger" : "")} value={due} onChange={(e) => setDue(maskDateTime(e.target.value))} inputMode="numeric" maxLength={16} placeholder="dd/mm/yyyy hh:mm" />
        </Field>
      )}
    </FormSheet>
  );
}

function DealSheet({ busy, onClose, save }: { busy: boolean; onClose: () => void; save: (p: Record<string, string>) => Promise<void> }) {
  const [title, setTitle] = useState("");
  const [value, setValue] = useState("");
  const go = () => { if (title.trim() && !busy) void save({ title: title.trim(), value }); };
  return (
    <FormSheet title="Thêm đơn hàng" text="Thêm đơn hàng" enabled={!!title.trim()} loading={busy} onSubmit={go} onClose={onClose}>
      <Field label="Tên đơn hàng"><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="20 ly cà phê mang đi" /></Field>
      <Field label="Số tiền (đồng, không bắt buộc)"><input className="input" value={value} onChange={(e) => setValue(e.target.value)} inputMode="numeric" placeholder="500000" /></Field>
    </FormSheet>
  );
}

function EmailSheet({ to: addr, canSend, subject0, text0, busy, onClose, send }: { to: string; canSend: boolean; subject0: string; text0: string; busy: boolean; onClose: () => void; send: (p: Record<string, string>) => Promise<void> }) {
  const { say } = useTg();
  const [subject, setSubject] = useState(subject0);
  const [text, setText] = useState(text0);
  const ok = !!subject.trim() && !!text.trim();
  const go = () => { if (ok && !busy) void send({ subject: subject.trim(), text: text.trim() }); };
  // Không gửi được (chưa có email / tắt email): chỉ cho chép bản nháp
  const copy = () => { void navigator.clipboard?.writeText(text); say("Đã chép — dán vào Zalo hoặc email", "info"); };
  return (
    <FormSheet title={canSend ? "Gửi email" : "Tin trả lời"} text={canSend ? "Gửi email" : "Chép lại"} enabled={canSend ? ok : !!text.trim()} loading={busy} onSubmit={canSend ? go : copy} onClose={onClose}>
      {canSend && <p className="mb-3 break-all px-1 text-[13px] text-muted">Gửi tới {addr}</p>}
      {canSend && <Field label="Tiêu đề"><input className="input" value={subject} onChange={(e) => setSubject(e.target.value)} /></Field>}
      <Field label="Nội dung"><textarea className="input" rows={8} value={text} onChange={(e) => setText(e.target.value)} placeholder="Viết nội dung thư tại đây" /></Field>
    </FormSheet>
  );
}
