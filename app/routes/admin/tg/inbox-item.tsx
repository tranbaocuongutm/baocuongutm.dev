// /admin/tg/inbox/:id — Đọc thư, trả lời, đánh dấu, thư rác, xoá
import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { Ban, Mail, Trash2, UserRound } from "lucide-react";
import { fmtDateTime } from "~/lib/time";
import { confirmTg, to, useAdmAction, useAdmQuery } from "~/components/tg/core";
import type { Msg } from "./inbox";
import { Badge, Btn, Card, Field, List, MainAction, QueryView, Row, Screen, Sk } from "~/components/tg/ui";

type Data = { sel: Msg | null; canWrite: boolean };
const REFRESH = ["inbox", "api:boot", "dashboard"];

export default function InboxItemScreen() {
  const { id = "" } = useParams();
  const nav = useNavigate();
  const q = useAdmQuery<Data>("inbox", { query: { box: "in", id } });
  const act = useAdmAction<{ message?: string }>("inbox", { refresh: REFRESH, ok: (r) => r.data?.message ?? "Đã xong" });
  const mark = useAdmAction("inbox", { refresh: REFRESH });
  const [text, setText] = useState("");
  const marked = useRef("");

  const sel = q.data?.sel;
  // mở thư chưa đọc → đánh dấu đã đọc, mỗi thư một lần (để nút "Chưa đọc" không bị ghi đè)
  useEffect(() => {
    if (sel && sel.direction === "in" && !sel.is_read && marked.current !== sel.id) {
      marked.current = sel.id;
      mark.mutate({ form: { intent: "read", id: sel.id } });
    }
  }, [sel?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const leave = () => nav(to("inbox"), { replace: true });
  const canReply = !!sel && !!q.data?.canWrite && sel.direction === "in" && sel.status !== "spam";
  const send = () => { if (text.trim() && sel) act.mutate({ form: { intent: "reply", id: sel.id, text: text.trim() } }, { onSuccess: () => setText("") }); };

  return (
    <Screen title={sel ? (sel.direction === "in" ? "Thư đến" : "Thư đã gửi") : "Thư"} back>
      <QueryView q={q} skeleton={<div className="grid gap-3"><Sk h={120} r={14} /><Sk h={160} r={14} /></div>}
        empty={{ when: (d) => !d.sel, icon: Mail, text: "Không tìm thấy thư này. Có thể thư đã bị xoá." }}>
        {(d) => {
          const m = d.sel as Msg;
          const w = d.canWrite;
          return (
            <>
              <Card className="mb-3 grid gap-2">
                <h2 className="break-words text-[18px] font-semibold leading-snug">{m.subject || "(không tiêu đề)"}</h2>
                {(m.status === "failed" || m.status === "spam") && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {m.status === "failed" && <Badge tone="danger">Gửi lỗi</Badge>}
                    {m.status === "spam" && <Badge>Thư rác</Badge>}
                  </div>
                )}
                {m.status === "failed" && m.error && <p className="break-words text-[13px] text-danger">{m.error}</p>}
                <p className="break-words text-[13px] text-muted">
                  {m.direction === "in" ? <>Từ <b className="font-medium text-ink">{m.from_addr}</b> tới {m.to_addr}</> : <>Gửi tới <b className="font-medium text-ink">{m.to_addr}</b></>} · {fmtDateTime(m.created_at)}
                </p>
                <p className="whitespace-pre-wrap break-words rounded-xl bg-fill/60 p-3 text-[15px] leading-relaxed">{m.text_body || "(không có nội dung)"}</p>
              </Card>
              {m.contact_id && <List className="mb-3"><Row icon={UserRound} to={to("crm", m.contact_id)} title="Hồ sơ khách" sub={m.contact ?? undefined} /></List>}
              {w && (
                <div className="mb-4 grid grid-cols-2 gap-2">
                  {m.direction === "in" && <Btn icon={Mail} loading={act.isPending} onClick={() => act.mutate({ form: { intent: "unread", id: m.id } })}>Chưa đọc</Btn>}
                  {m.direction === "in" && (
                    <Btn icon={Ban} loading={act.isPending}
                      onClick={() => act.mutate({ form: { intent: m.status === "spam" ? "not-spam" : "spam", id: m.id } })}>{m.status === "spam" ? "Không phải rác" : "Thư rác"}</Btn>
                  )}
                  <Btn kind="danger" icon={Trash2} className="col-span-2" loading={act.isPending}
                    onClick={async () => { if (await confirmTg("Xoá thư này?")) act.mutate({ form: { intent: "delete", id: m.id } }, { onSuccess: leave }); }}>Xoá thư</Btn>
                </div>
              )}
              {canReply && (
                <Field label={`Trả lời ${m.from_addr}`}>
                  <textarea className="input w-full rounded-xl bg-paper" rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder="Ví dụ: Cảm ơn bạn, mình sẽ liên hệ lại sớm." />
                </Field>
              )}
            </>
          );
        }}
      </QueryView>
      <MainAction text="Gửi trả lời" onClick={send} enabled={!!text.trim()} loading={act.isPending} visible={canReply && !!text.trim()} />
    </Screen>
  );
}
