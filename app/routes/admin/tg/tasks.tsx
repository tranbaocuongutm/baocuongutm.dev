// /admin/tg/tasks — Việc cần làm
import { useState } from "react";
import { useSearchParams } from "react-router";
import { Bell, Check, CheckCircle2, Clock, ListChecks, Plus, Repeat, Trash2, X } from "lucide-react";
import { fmtDateTime } from "~/lib/time";
import { confirmTg, haptic, REPEAT, useAdmAction, useAdmQuery, useTg, useWhen } from "~/components/tg/core";
import { Badge, Btn, Card, Field, List, QueryView, Screen, Seg, Sheet, SkRows } from "~/components/tg/ui";

type Task = { id: string; title: string; due_at: number | null; repeat: string | null; done: number; done_at: number | null; source: string | null };
type Filter = "open" | "late" | "done" | "all";
type Data = { tasks: Task[]; f: Filter; now: number; counts: Record<Filter, number> };
type Res = { ok?: boolean; message?: string };
type Form = Record<string, string | string[]>;

const FILTERS: { value: Filter; label: string }[] = [
  { value: "open", label: "Đang làm" }, { value: "late", label: "Quá hạn" }, { value: "done", label: "Đã xong" }, { value: "all", label: "Tất cả" },
];
const EMPTY: Record<Filter, string> = {
  open: "Chưa có việc nào. Gõ vào ô phía trên để thêm.", late: "Không có việc nào quá hạn.",
  done: "Chưa có việc nào đã xong.", all: "Chưa có việc nào. Gõ vào ô phía trên để thêm.",
};
const CHIPS = [
  { value: "+1h", label: "Sau 1 giờ" }, { value: "20h hôm nay", label: "Tối nay 8 giờ" },
  { value: "mai 8h", label: "Mai 8 giờ sáng" }, { value: "mỗi ngày 8h", label: "Mỗi ngày 8 giờ" },
];
const REFRESH = ["tasks", "dashboard", "api:boot"];

function WhenHint({ w, text }: { w: { at: number | null; repeat: string | null; checking: boolean }; text: string }) {
  if (!text.trim()) return null;
  return (
    <p className={"px-1 text-[13px] " + (w.at ? "text-success" : "text-muted")}>
      {w.checking ? "Đang hiểu…" : w.at ? `Nhắc ${fmtDateTime(w.at)}${w.repeat ? ` · ${REPEAT[w.repeat] ?? ""}` : ""}` : "Chưa hiểu thời điểm này"}
    </p>
  );
}

export default function TasksScreen() {
  const { api } = useTg();
  const [sp, setSp] = useSearchParams();
  const raw = sp.get("f");
  const f: Filter = raw === "late" || raw === "done" || raw === "all" ? raw : "open";
  const q = useAdmQuery<Data>("tasks", { query: { f } });
  const act = useAdmAction<Res>("tasks", { refresh: REFRESH, ok: (r) => r.data.message ?? "Đã lưu" });
  const [text, setText] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [sel, setSel] = useState<string[]>([]);
  const w = useWhen(text, api);
  const sent = (act.variables?.form ?? {}) as Record<string, unknown>;
  const busyId = act.isPending ? String(sent.id ?? "") : "";

  const setFilter = (v: Filter) => {
    const n = new URLSearchParams(sp);
    if (v === "open") n.delete("f"); else n.set("f", v);
    setSp(n, { replace: true });
    setSel([]);
  };
  const send = (form: Form, after?: () => void) => act.mutate({ form }, { onSuccess: () => after?.() });

  const add = () => {
    const t = text.trim();
    if (!t || act.isPending) return;
    send({ intent: "add", text: t }, () => setText(""));
  };
  const toggle = (t: Task) => { haptic("tap"); send({ intent: t.done ? "undo" : "done", id: t.id }); };
  const remove = async (t: Task, after?: () => void) => {
    if (!(await confirmTg(`Xoá việc “${t.title.slice(0, 60)}”?`))) return;
    send({ intent: "delete", id: t.id }, after);
  };
  const clearDone = async (n: number) => {
    if (!(await confirmTg(`Xoá tất cả ${n} việc đã xong?`))) return;
    send({ intent: "clearDone" });
  };
  const bulk = async (action: "done" | "delete") => {
    if (!sel.length) return;
    if (action === "delete" && !(await confirmTg(`Xoá ${sel.length} việc đã chọn?`))) return;
    send({ intent: "bulk", action, ids: sel }, () => { setSel([]); setSelecting(false); });
  };
  const pick = (id: string) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  return (
    <Screen
      title="Việc cần làm"
      right={q.data && q.data.tasks.length > 0 ? (
        <button type="button" aria-pressed={selecting} onClick={() => { setSelecting(!selecting); setSel([]); }}
          className="flex h-11 items-center gap-1.5 rounded-full px-3 text-[15px] font-medium text-[var(--link)] active:bg-fill">
          {selecting ? "Xong" : <><ListChecks size={18} />Chọn</>}
        </button>
      ) : undefined}
    >
      <Card className="mb-3 grid gap-2">
        <div className="flex gap-2">
          <input className="input min-w-0 flex-1" value={text} maxLength={500} enterKeyHint="send" autoComplete="off"
            onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()}
            placeholder="Ví dụ: mai 9h gọi anh Vinh" aria-label="Việc mới" />
          <Btn kind="primary" icon={Plus} onClick={add} disabled={!text.trim()} loading={act.isPending && sent.intent === "add"} className="shrink-0 !px-3.5">Thêm</Btn>
        </div>
        {text.trim()
          ? <WhenHint w={w} text={text} />
          : <p className="flex items-center gap-1.5 px-1 text-[13px] text-muted"><Bell size={13} className="shrink-0" />Ghi cả giờ để được nhắc đúng lúc</p>}
      </Card>

      <Seg value={f} onChange={setFilter} options={FILTERS.map((o) => ({ ...o, count: q.data?.counts[o.value] }))} />

      <QueryView q={q} skeleton={<SkRows n={6} />} empty={{ when: (d) => d.tasks.length === 0, icon: CheckCircle2, text: EMPTY[f] }}>
        {(d) => (
          <>
            {f === "done" && d.counts.done > 0 && (
              <div className="mb-3"><Btn kind="danger" icon={Trash2} onClick={() => void clearDone(d.counts.done)}>Xoá tất cả việc đã xong</Btn></div>
            )}
            <List className={sel.length ? "mb-24" : ""}>
              {d.tasks.map((t) => {
                const late = !t.done && t.due_at !== null && t.due_at < d.now;
                const on = sel.includes(t.id);
                const ticked = selecting ? on : !!t.done;
                return (
                  <div key={t.id} className={"flex min-h-[56px] items-center gap-1 pl-1 pr-1.5 transition-opacity " + (busyId === t.id ? "opacity-50 " : "") + (on ? "bg-accent/10" : "")}>
                    <button type="button" className="grid size-11 shrink-0 place-items-center" onClick={() => (selecting ? pick(t.id) : toggle(t))}
                      aria-label={selecting ? "Chọn việc" : t.done ? "Mở lại việc" : "Đánh dấu xong"}>
                      <span className={"grid size-6 place-items-center border-2 " + (selecting ? "rounded-md " : "rounded-full ") + (ticked ? "border-success bg-success text-white" : "border-line")}>
                        {ticked && <Check size={14} strokeWidth={3} />}
                      </span>
                    </button>
                    <button type="button" className="min-w-0 flex-1 py-2 text-left" onClick={() => { haptic("tap"); if (selecting) pick(t.id); else setOpenId(t.id); }}>
                      <span className={"block truncate text-[15px] font-medium " + (t.done ? "text-muted line-through" : "")}>{t.title}</span>
                      <span className={"mt-0.5 flex min-w-0 items-center gap-1.5 text-[13px] " + (late ? "font-semibold text-danger" : "text-muted")}>
                        {t.repeat ? <Repeat size={12} className="shrink-0" /> : <Clock size={12} className="shrink-0" />}
                        <span className="truncate">
                          {t.done && t.done_at && !t.repeat ? `Xong ${fmtDateTime(t.done_at)}` : t.due_at ? fmtDateTime(t.due_at) : "Chưa đặt giờ"}
                          {t.repeat ? ` · ${REPEAT[t.repeat] ?? ""}` : ""}
                        </span>
                        {late && <Badge tone="danger">Quá hạn</Badge>}
                      </span>
                    </button>
                    {!selecting && (
                      <button type="button" className="grid size-11 shrink-0 place-items-center text-muted active:text-danger" aria-label={`Xoá việc: ${t.title}`} onClick={() => void remove(t)}>
                        <Trash2 size={18} />
                      </button>
                    )}
                  </div>
                );
              })}
            </List>
          </>
        )}
      </QueryView>

      {selecting && sel.length > 0 && (
        <div className="fixed inset-x-0 bottom-[calc(var(--tabbar-h,64px)+8px)] z-20 flex gap-2 px-3.5">
          <Btn kind="primary" icon={Check} className="flex-1 shadow-lg" loading={act.isPending} onClick={() => void bulk("done")}>Xong ({sel.length})</Btn>
          <Btn kind="danger" icon={Trash2} className="flex-1 !bg-paper shadow-lg" disabled={act.isPending} onClick={() => void bulk("delete")}>Xoá ({sel.length})</Btn>
          <Btn icon={X} className="shadow-lg" onClick={() => setSel([])}>Bỏ</Btn>
        </div>
      )}

      <TaskSheet task={q.data?.tasks.find((t) => t.id === openId) ?? null} onClose={() => setOpenId(null)} send={send} busy={act.isPending} onDelete={remove} />
    </Screen>
  );
}

function TaskSheet({ task, onClose, send, busy, onDelete }: {
  task: Task | null; onClose: () => void; busy: boolean;
  send: (form: Form, after?: () => void) => void;
  onDelete: (t: Task, after?: () => void) => Promise<void>;
}) {
  const { api } = useTg();
  const [when, setWhen] = useState("");
  const [title, setTitle] = useState<{ id: string; v: string } | null>(null);
  const w = useWhen(when, api);
  const close = () => { setWhen(""); setTitle(null); onClose(); };
  const name = task && title?.id === task.id ? title.v : task?.title ?? "";
  const go = (form: Form) => { if (task) send({ ...form, id: task.id }, close); };

  return (
    <Sheet open={!!task} onClose={close} title="Việc cần làm">
      {task && (
        <div className="grid gap-3 pb-2">
          <Field label="Nội dung">
            <div className="flex gap-2">
              <input className="input min-w-0 flex-1" value={name} maxLength={300} onChange={(e) => setTitle({ id: task.id, v: e.target.value })} />
              <Btn disabled={busy || !name.trim() || name.trim() === task.title} onClick={() => go({ intent: "rename", title: name.trim() })}>Lưu</Btn>
            </div>
          </Field>
          <p className="flex items-center gap-1.5 px-1 text-[13px] text-muted">
            <Clock size={14} className="shrink-0" />
            {task.due_at ? `Nhắc lúc ${fmtDateTime(task.due_at)}${task.repeat ? ` · ${REPEAT[task.repeat] ?? ""}` : ""}` : "Chưa đặt giờ nhắc"}
          </p>
          <div>
            <span className="mb-1.5 block px-1 text-[13px] font-semibold text-muted">Đổi giờ nhắc</span>
            <div className="flex flex-wrap gap-2">
              {CHIPS.map((c) => <Btn key={c.value} disabled={busy} onClick={() => go({ intent: "when", text: c.value })}>{c.label}</Btn>)}
              {task.repeat && <Btn disabled={busy} onClick={() => go({ intent: "noRepeat" })}>Không lặp nữa</Btn>}
            </div>
          </div>
          <div className="grid gap-1.5">
            <div className="flex gap-2">
              <input className="input min-w-0 flex-1" value={when} onChange={(e) => setWhen(e.target.value)} placeholder="Ví dụ: thứ 6 14h" aria-label="Giờ nhắc mới" enterKeyHint="done" />
              <Btn kind="primary" disabled={busy || !when.trim()} onClick={() => go({ intent: "when", text: when.trim() })}>Đặt</Btn>
            </div>
            <WhenHint w={w} text={when} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Btn icon={Check} disabled={busy} onClick={() => go({ intent: task.done ? "undo" : "done" })}>{task.done ? "Mở lại" : "Xong"}</Btn>
            <Btn kind="danger" icon={Trash2} disabled={busy} onClick={() => void onDelete(task, close)}>Xoá</Btn>
          </div>
        </div>
      )}
    </Sheet>
  );
}
