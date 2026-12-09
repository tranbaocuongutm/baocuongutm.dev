// /admin/tg/newsletter/:id — Chiến dịch
import { useState } from "react";
import { useNavigate, useParams } from "react-router";
import { CalendarClock, Eye, FileText, Send, Undo2 } from "lucide-react";
import { fmtDateTime } from "~/lib/time";
import { QUICK_WHEN, confirmTg, haptic, idFromRedirect, to, useAdmAction, useAdmQuery, useTg, useWhen } from "~/components/tg/core";
import { Badge, Btn, Empty, Field, List, MainAction, Note, QueryView, Row, Screen, Seg, Select, Sheet, SkForm, Switch } from "~/components/tg/ui";
import { CAMP_STATUS, SEG_LABEL, segTotal, type NL, type Seg as SegKey } from "~/components/tg/parts/newsletter";

const ROUTE = "newsletter";
const SITE = "https://baocuongutm.dev";
const REFRESH = ["newsletter", "api:boot"];

export default function CampaignScreen() {
  const { id = "new" } = useParams();
  const q = useAdmQuery<NL>(ROUTE, { query: { tab: "campaigns", edit: id } });
  const nav = useNavigate();
  return (
    <Screen title={id === "new" ? "Chiến dịch mới" : "Chiến dịch"} back>
      <QueryView q={q} skeleton={<SkForm n={5} />}
        empty={{ when: (d) => id !== "new" && !d.editing, icon: FileText, text: "Không tìm thấy chiến dịch.", action: "Về danh sách", onAction: () => nav(to("newsletter") + "?tab=campaigns", { replace: true }) }}>
        {(d) => <Editor key={d.editing?.id ?? "new"} d={d} />}
      </QueryView>
    </Screen>
  );
}

function Editor({ d }: { d: NL }) {
  const { api } = useTg();
  const nav = useNavigate();
  const c = d.editing;
  const locked = !!c && c.status !== "draft" && c.status !== "failed";
  const ro = locked || !d.canWrite;

  const [name, setName] = useState(c?.name ?? "");
  const [segment, setSegment] = useState<SegKey>(c?.segment ?? "all");
  const [subject, setSubject] = useState(c?.subject ?? "");
  const [pre, setPre] = useState(c?.preheader ?? "");
  const [body, setBody] = useState(c?.body_md ?? "");
  const [postId, setPostId] = useState(c?.post_id ?? "");
  const [when, setWhen] = useState("");
  const [preview, setPreview] = useState<{ html: string; subject: string } | null>(null);
  const w = useWhen(when, api);
  const total = segTotal(d.stats, segment);
  const promo = subject.startsWith("[QC] ");

  const act = useAdmAction<{ message?: string; id?: string; done?: boolean; preview?: string; subject?: string }>(ROUTE, { refresh: REFRESH });
  const busy = act.isPending;
  const fields = { name, segment, subject, preheader: pre, body_md: body, post_id: postId };
  const send = (intent: string, extra: Record<string, string> = {}) =>
    act.mutateAsync({ form: { intent, ...(c ? { id: c.id } : {}), ...fields, ...extra }, method: "POST" });
  const { say } = useTg();
  const done = (msg?: string) => { haptic("ok"); say(msg ?? "Đã lưu", "ok"); };
  const guard = (fn: () => void) => () => { if (!name.trim()) { say("Hãy đặt tên chiến dịch.", "error"); return; } fn(); };

  const save = guard(() => void send("save").then((r) => {
    done(r.data.message);
    const nid = r.data.id ?? idFromRedirect(r.redirect);
    if (!c && nid) nav(to("newsletter", nid), { replace: true });
  }).catch(() => {}));
  const doPreview = () => void send("preview").then((r) => setPreview({ html: r.data.preview ?? "", subject: r.data.subject ?? subject })).catch(() => {});
  const doTest = () => void send("test").then((r) => done(r.data.message)).catch(() => {});
  const schedule = guard(() => void send("schedule", { when }).then((r) => {
    done(r.data.message);
    const nid = r.data.id ?? idFromRedirect(r.redirect);
    if (!c && nid) nav(to("newsletter", nid), { replace: true });
  }).catch(() => {}));
  const sendNow = guard(() => void (async () => {
    if (!(await confirmTg(`Gửi ngay cho ${total} người đang nhận? Không thể thu hồi.`))) return;
    try {
      const r = await send("now");
      done(r.data.message);
      const nid = r.data.id ?? idFromRedirect(r.redirect);
      if (!c && nid) nav(to("newsletter", nid), { replace: true });
    } catch { /* đã báo lỗi */ }
  })());
  const unschedule = async () => {
    if (!c || !(await confirmTg("Huỷ hẹn giờ gửi? Chiến dịch sẽ về nháp."))) return;
    act.mutate({ form: { intent: "cancel", id: c.id } }, { onSuccess: (r) => done(r.data.message ?? "Đã huỷ hẹn") });
  };

  const fromPost = (pid: string) => {
    setPostId(pid);
    const p = d.posts.find((x) => x.id === pid);
    if (!p) return;
    setSubject((promo ? "[QC] " : "") + p.title);
    setPre(p.excerpt ?? "");
    setBody(`Chào {name},\n\n${p.excerpt ?? p.title}\n\n[Đọc tiếp](${SITE}/blog/${p.slug})\n`);
    if (!name.trim()) setName(p.title.slice(0, 120));
  };
  const setPromo = (on: boolean) => setSubject((v) => { const bare = v.replace(/^\[QC\]\s*/, ""); return on ? "[QC] " + bare : bare; });

  const [stLab, stTone] = c ? CAMP_STATUS[c.status] ?? CAMP_STATUS.draft : CAMP_STATUS.draft;
  const input = "input w-full rounded-xl bg-paper disabled:opacity-60";

  return (
    <>
      {!d.ready && <Note tone="warn">Chưa bật dịch vụ gửi thư hàng loạt. Bạn vẫn soạn, xem trước và gửi thử được.</Note>}
      {c && (
        <div className="mb-3 flex flex-wrap items-center gap-2 px-1 text-[13px] text-muted">
          <Badge tone={stTone}>{stLab}</Badge>
          {c.status === "scheduled" && c.scheduled_at ? <span>Hẹn {fmtDateTime(c.scheduled_at)}</span> : null}
          {c.status === "sent" && c.sent_at ? <span>Xong {fmtDateTime(c.sent_at)}</span> : null}
          {c.status !== "draft" && <span>Đã gửi {c.sent ?? 0}{c.bad ? `, lỗi ${c.bad}` : ""}</span>}
        </div>
      )}
      {c?.status === "failed" && <Note tone="danger">Lần gửi trước không thành công{c.error ? `: ${c.error}` : "."}</Note>}
      {locked && <Note>Thư {c!.status === "scheduled" ? "đã hẹn giờ" : c!.status === "sending" ? "đang gửi" : "đã gửi xong"} nên không sửa được{c!.status === "scheduled" ? ". Huỷ hẹn để sửa lại." : "."}</Note>}

      <Field label="Tên chiến dịch (chỉ mình bạn thấy)">
        <input className={input} value={name} onChange={(e) => setName(e.target.value)} maxLength={120} disabled={ro} placeholder="Ví dụ: Thư tháng 12" />
      </Field>
      <div className="mb-3">
        <div className="mb-1.5 px-1 text-[13px] font-semibold text-muted">Gửi cho</div>
        {ro ? <p className="px-1 text-[15px]">{SEG_LABEL[segment]}</p> : (
          <Seg className="!mb-1" value={segment} onChange={(v) => setSegment(v as SegKey)} options={[{ value: "owner", label: "Chủ quán" }, { value: "gamer", label: "Cộng đồng game" }, { value: "all", label: "Tất cả" }]} />
        )}
        <p className="px-1 text-[12px] text-muted">Sẽ gửi tới <b className="text-ink">{total}</b> người đang nhận.</p>
      </div>
      {!ro && (
        <Field label="Lấy nội dung từ bài viết (không bắt buộc)">
          <Select label="Bài đã đăng" value={postId} onChange={fromPost} placeholder="Không dùng bài"
            options={[{ value: "", label: "Không dùng bài" }, ...d.posts.map((p) => ({ value: p.id, label: p.title }))]} />
        </Field>
      )}
      <Field label="Tiêu đề thư">
        <input className={input} value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={200} disabled={ro} placeholder="Ví dụ: Ưu đãi cuối năm cho bạn" />
      </Field>
      <List className="mb-3"><Switch on={promo} onChange={setPromo} disabled={ro} label="Thư quảng cáo" sub="Thêm chữ [QC] vào tiêu đề" /></List>
      <Field label="Nội dung thư" hint="Gõ {name} để chèn tên người nhận.">
        <textarea className={`${input} min-h-60 leading-snug`} value={body} onChange={(e) => setBody(e.target.value)} rows={12} disabled={ro} placeholder="Chào {name}, ..." />
      </Field>
      <Field label="Dòng xem trước trong hộp thư (không bắt buộc)">
        <input className={input} value={pre} onChange={(e) => setPre(e.target.value)} maxLength={200} disabled={ro} placeholder="Ví dụ: Giảm 20% đến hết tháng" />
      </Field>

      {d.canWrite && !locked && (
        <>
          <div className="mb-1 grid grid-cols-2 gap-2">
            <Btn icon={Eye} loading={busy} onClick={doPreview}>Xem trước</Btn>
            <Btn icon={Send} loading={busy} onClick={doTest}>Gửi thử cho tôi</Btn>
          </div>
          <p className="mb-4 break-all px-1 text-[12px] text-muted">Thư thử gửi tới {d.myEmail}</p>

          <div className="mb-3 rounded-[14px] bg-paper p-3.5">
            <h2 className="mb-2 text-[13px] font-semibold uppercase tracking-wide text-muted">Gửi chiến dịch</h2>
            <input className="input w-full rounded-xl" value={when} onChange={(e) => setWhen(e.target.value)} disabled={!d.ready} aria-label="Hẹn giờ gửi" placeholder="Ví dụ: mai 8h, 15/12 9:00" />
            <div className="-mx-3.5 mt-2 flex gap-1.5 overflow-x-auto px-3.5 [scrollbar-width:none]">
              {QUICK_WHEN.map((t) => <button key={t} type="button" disabled={!d.ready} onClick={() => setWhen(t)} className="h-9 shrink-0 rounded-full bg-fill px-3.5 text-[14px] disabled:opacity-50">{t}</button>)}
            </div>
            <p className={`mt-2 px-1 text-[12px] ${w.at && !w.repeat ? "text-success" : w.repeat ? "text-danger" : "text-muted"}`}>
              {w.at ? (w.repeat ? "Chiến dịch chỉ gửi một lần, không lặp." : `Sẽ gửi ${fmtDateTime(w.at)}`) : w.checking ? "Đang hiểu…" : "Gõ giờ gửi, ví dụ: mai 8h"}
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Btn icon={CalendarClock} disabled={!d.ready || !w.at || !!w.repeat} loading={busy} onClick={schedule}>Hẹn giờ</Btn>
              <Btn kind="primary" icon={Send} disabled={!d.ready || total === 0} loading={busy} onClick={sendNow}>Gửi ngay ({total})</Btn>
            </div>
            {!d.ready && <p className="mt-2 px-1 text-[12px] text-warning">Chưa bật gửi hàng loạt nên chưa hẹn giờ hay gửi được.</p>}
          </div>
        </>
      )}
      {d.canWrite && c?.status === "scheduled" && <Btn kind="danger" full icon={Undo2} loading={busy} onClick={() => void unschedule()}>Huỷ hẹn giờ</Btn>}

      <MainAction text="Lưu" onClick={save} loading={busy} visible={!ro && !preview} />

      <Sheet open={!!preview} onClose={() => setPreview(null)} title="Xem trước thư" tall>
        {preview && (
          <div className="grid gap-2 p-4">
            <p className="break-words text-[12px] text-muted">Người nhận mẫu “Bạn” · Tiêu đề: {preview.subject}</p>
            <iframe title="Xem trước thư" sandbox="" srcDoc={preview.html} className="h-[62dvh] w-full rounded-xl border border-line bg-white" />
          </div>
        )}
      </Sheet>
    </>
  );
}
