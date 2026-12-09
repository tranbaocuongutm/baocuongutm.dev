import { useCallback, useState } from "react";
import { Bell, Check, CheckCircle2, Clock, Plus, Repeat, Trash2 } from "lucide-react";
import { fmtDateTime } from "~/lib/time";
import { Empty, ErrorState, Primary, REPEAT, Sheet, SkRows, type Task, confirmTg, haptic, useApp, useLoad, useMainButton, useWhen } from "../kit";

export function Tasks() {
  const { api, say, refresh } = useApp();
  const [text, setText] = useState("");
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<Task | null>(null);
  const fn = useCallback(() => api<{ items: Task[] }>("tasks"), [api]);
  const list = useLoad(fn);
  const w = useWhen(text, api);
  const items = list.data?.items;

  const add = async (): Promise<void> => {
    const t = text.trim();
    if (!t || adding) return;
    setAdding(true);
    try { await api("addTask", { text: t }); setText(""); say("Đã thêm việc"); list.reload(); refresh(); }
    catch (e) { say((e as Error).message, "error", () => void add()); }
    finally { setAdding(false); }
  };
  const native = useMainButton({ text: "Thêm việc", enabled: !!text.trim(), loading: adding, onClick: () => void add(), visible: !open && !!text.trim() });

  const toggle = async (t: Task): Promise<void> => {
    const put = (f: (x: Task) => Task) => list.patch((d) => ({ items: d.items.map((x) => (x.id === t.id ? f(x) : x)) }));
    haptic("tap");
    put((x) => ({ ...x, done: x.done ? 0 : 1 }));
    try {
      const r = await api<{ next?: number | null }>("taskDone", { id: t.id });
      if (r.next) put((x) => ({ ...x, done: 0, due_at: r.next ?? x.due_at }));
      say(r.next ? `Xong! Lần tới ${fmtDateTime(r.next)}` : t.done ? "Đã mở lại việc" : "Xong rồi, giỏi quá!");
      refresh();
    } catch (e) {
      put(() => t);
      say((e as Error).message, "error", () => void toggle(t));
    }
  };

  const remove = async (t: Task): Promise<void> => {
    if (!(await confirmTg(`Xoá việc “${t.title.slice(0, 60)}”?`))) return;
    const before = list.data;
    list.patch((d) => ({ items: d.items.filter((x) => x.id !== t.id) }));
    try { await api("taskDelete", { id: t.id }); haptic("ok"); say("Đã xoá việc"); refresh(); }
    catch (e) { if (before) list.patch(() => before); say((e as Error).message, "error", () => void remove(t)); }
  };
  const clearDone = async (): Promise<void> => {
    if (!(await confirmTg("Xoá tất cả việc đã xong?"))) return;
    try { const r = await api<{ n: number }>("taskClearDone"); say(`Đã xoá ${r.n} việc`); list.reload(); refresh(); }
    catch (e) { say((e as Error).message, "error", () => void clearDone()); }
  };

  const now = Date.now() / 1000;
  const openItems = items?.filter((t) => !t.done) ?? [];
  const doneItems = items?.filter((t) => t.done) ?? [];

  return (
    <>
      <h1 className="title">Việc cần làm</h1>
      <div className="card">
        <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void add()} placeholder="vd: mai 9h gọi anh Vinh · mỗi ngày 8h đọc tin" aria-label="Việc mới" />
        <div className="inrow between">
          <small className={w.at ? "ok" : "hint"}>
            {w.at ? <><Bell size={13} /> Nhắc {fmtDateTime(w.at)}{w.repeat ? ` · ${REPEAT[w.repeat] ?? ""}` : ""}</> : w.checking ? "Đang hiểu…" : "Ghi giờ trong câu để bot nhắc đúng lúc"}
          </small>
          <Primary native={native} small text="Thêm việc" icon={<Plus size={16} />} disabled={!text.trim()} loading={adding} onClick={() => void add()} />
        </div>
      </div>
      {list.loading && !items ? <SkRows n={5} /> : list.error && !items ? <ErrorState text={list.error} retry={list.reload} /> : items && (
        <>
          {!openItems.length && <Empty icon={CheckCircle2} text="Không còn việc nào. Thêm việc mới ở ô phía trên nhé." />}
          {openItems.length > 0 && (
            <div className="list">
              {openItems.map((t) => (
                <div key={t.id} className="row task">
                  <button className="check" aria-label={`Đánh dấu xong: ${t.title}`} onClick={() => void toggle(t)} />
                  <button className="grow txt" onClick={() => { haptic("tap"); setOpen(t); }}>
                    <span>{t.title}</span>
                    {t.due_at && <small className={t.due_at < now ? "late" : "hint"}>{t.repeat ? <Repeat size={12} /> : <Clock size={12} />} {fmtDateTime(t.due_at)}{t.repeat ? ` · ${REPEAT[t.repeat] ?? ""}` : ""}</small>}
                  </button>
                  <button className="del" aria-label={`Xoá việc: ${t.title}`} onClick={() => void remove(t)}><Trash2 size={17} /></button>
                </div>
              ))}
            </div>
          )}
          {doneItems.length > 0 && <>
            <div className="inrow between"><h2>Đã xong (3 ngày qua)</h2><button className="ghost fit danger" onClick={() => void clearDone()}><Trash2 size={15} /> Xoá hết</button></div>
            <div className="list dim">
              {doneItems.map((t) => <div key={t.id} className="row task"><button className="check on" aria-label={`Mở lại: ${t.title}`} onClick={() => void toggle(t)}><Check size={14} /></button><span className="grow strike">{t.title}</span><button className="del" aria-label={`Xoá việc: ${t.title}`} onClick={() => void remove(t)}><Trash2 size={17} /></button></div>)}
            </div>
          </>}
        </>
      )}
      {open && <TaskSheet task={open} close={() => setOpen(null)} done={() => { setOpen(null); list.reload(); refresh(); }} />}
    </>
  );
}

export function TaskSheet({ task, close, done }: { task: Task; close: () => void; done: () => void }) {
  const { api, say } = useApp();
  const [when, setWhen] = useState("");
  const [busy, setBusy] = useState(false);
  const w = useWhen(when, api);
  const act = async (op: string, extra: Record<string, unknown> = {}, ok = "Xong"): Promise<void> => {
    setBusy(true);
    try { await api(op, { id: task.id, ...extra }); say(ok); done(); }
    catch (e) { say((e as Error).message, "error", () => void act(op, extra, ok)); setBusy(false); }
  };
  return (
    <Sheet close={close}>
      <h3>{task.title}</h3>
      <p className="hint small">{task.due_at ? `Nhắc lúc ${fmtDateTime(task.due_at)}${task.repeat ? ` · ${REPEAT[task.repeat] ?? ""}` : ""}` : "Chưa đặt giờ nhắc"}</p>
      <label className="small hint"><Clock size={14} /> Đổi giờ nhắc</label>
      <div className="chips">{["+1h", "20h hôm nay", "mai 8h", "mỗi ngày 8h"].map((q) => (
        <button key={q} disabled={busy} onClick={() => void act("taskWhen", { when: q }, "Đã đổi giờ nhắc")}>{q}</button>
      ))}</div>
      <div className="inrow">
        <input value={when} onChange={(e) => setWhen(e.target.value)} placeholder="vd: thứ 6 14h" aria-label="Giờ nhắc mới" />
        <button className="btn sm" disabled={busy || !when.trim()} onClick={() => void act("taskWhen", { when }, "Đã đổi giờ nhắc")}>Đặt</button>
      </div>
      {when.trim() && <small className={w.at ? "ok" : "hint"}>{w.checking ? "Đang hiểu…" : w.at ? `→ ${fmtDateTime(w.at)}${w.repeat ? ` · ${REPEAT[w.repeat] ?? ""}` : ""}` : "Chưa hiểu thời điểm này"}</small>}
      <div className="actions">
        <button className="ghost" disabled={busy} onClick={() => void act("taskDone", {}, "Xong rồi!")}><Check size={16} /> Xong</button>
        <button className="ghost danger" disabled={busy} onClick={async () => { if (await confirmTg("Xoá việc này?")) void act("taskDelete", {}, "Đã xoá việc"); }}><Trash2 size={16} /> Xoá</button>
      </div>
    </Sheet>
  );
}

// ───────── Khách & thư ─────────
