import { useFetcher, useLoaderData, useSearchParams, data } from "react-router";
import { useEffect, useRef, useState } from "react";
import type { Route } from "./+types/tasks";
import { requirePerm } from "~/lib/auth.server";
import { all, audit, db, now, one, run, uid } from "~/lib/db.server";
import { cfContext } from "~/lib/context";
import { tgConfig } from "~/lib/telegram.server";
import { nextRepeat, parseWhen, type Repeat } from "~/lib/vn-when";
import { statusLabel, taskState } from "~/lib/status";
import { PageHead, Status, fmtDate, useActionToast } from "~/components/admin/ui";
import { Icon } from "~/components/admin/icons";
import { actions, useAppDispatch } from "~/store";

type Task = { id: string; title: string; due_at: number | null; repeat: Repeat; done: number; done_at: number | null; source: string | null };
const FILTERS = ["open", "late", "done", "all"] as const;
type Filter = (typeof FILTERS)[number];
const TAB_LABEL: Record<Filter, string> = { open: statusLabel("open"), late: statusLabel("late"), done: "Đã xong", all: "Tất cả" };
const REPEAT_LABEL: Record<string, string> = { daily: "Mỗi ngày", weekly: "Mỗi tuần", monthly: "Mỗi tháng" };
const CHIPS = [
  { value: "+1h", label: "Sau 1 giờ" }, { value: "20h hôm nay", label: "Tối nay 8 giờ" },
  { value: "mai 8h", label: "Mai 8 giờ sáng" }, { value: "mỗi ngày 8h", label: "Mỗi ngày 8 giờ" },
];

export async function loader({ request, context }: Route.LoaderArgs) {
  requirePerm(context, "dashboard");
  const sp = new URL(request.url).searchParams;
  const f: Filter = (FILTERS as readonly string[]).includes(sp.get("f") ?? "") ? (sp.get("f") as Filter) : "open";
  const d = db(context);
  const t = now();
  const where = f === "open" ? "done = 0" : f === "late" ? "done = 0 AND due_at IS NOT NULL AND due_at < ?" : f === "done" ? "done = 1" : "1=1";
  const order = f === "done" ? "done_at DESC LIMIT 100" : f === "all" ? "done ASC, due_at IS NULL, due_at ASC, created_at DESC LIMIT 300" : "due_at IS NULL, due_at ASC, created_at DESC LIMIT 300";
  const [tasks, c] = await Promise.all([
    all<Task>(d, "SELECT id, title, due_at, repeat, done, done_at, source FROM tasks WHERE " + where + " ORDER BY " + order, ...(f === "late" ? [t] : [])),
    one<{ open: number; late: number; done: number; total: number }>(d,
      "SELECT SUM(done=0) open, SUM(done=0 AND due_at IS NOT NULL AND due_at < ?) late, SUM(done=1) done, COUNT(*) total FROM tasks", t),
  ]);
  return { tasks, f, now: t, counts: { open: c?.open ?? 0, late: c?.late ?? 0, done: c?.done ?? 0, all: c?.total ?? 0 } };
}

function parseDue(text: string, t: number): { at: number; repeat: Repeat; rest: string } | null {
  const m = /^\+(\d{1,3})\s*h$/i.exec(text.trim());
  if (m) return { at: t + Number(m[1]) * 3600, repeat: null, rest: "" };
  return parseWhen(text, t);
}

export async function action({ request, context }: Route.ActionArgs) {
  const u = requirePerm(context, "dashboard");
  const f = await request.formData();
  const d = db(context);
  const intent = String(f.get("intent"));
  const t = now();
  const id = String(f.get("id") ?? "");
  const bad = (error: string) => data({ error }, { status: 400 });

  if (intent === "add") {
    const text = String(f.get("text") ?? "").trim().slice(0, 500);
    if (!text) return bad("Hãy nhập nội dung việc");
    const w = parseWhen(text, t);
    const title = ((w ? w.rest : "") || text).slice(0, 300);
    const chatId = (await tgConfig(context.get(cfContext).env)).chatId ?? null;
    const nid = uid("tk_");
    await run(d, "INSERT INTO tasks (id, title, due_at, repeat, done, chat_id, source, created_at) VALUES (?,?,?,?,0,?,'web',?)",
      nid, title, w?.at ?? null, w?.repeat ?? null, chatId, t);
    await audit(context, request, u.id, "task.create", "task", nid);
    return { ok: true, message: w ? "Đã thêm — nhắc " + fmtDate(w.at) : "Đã thêm việc (chưa đặt giờ)" };
  }

  if (intent === "bulk") {
    const ids = f.getAll("ids").map(String).filter(Boolean).slice(0, 200);
    const act = String(f.get("action"));
    if (!ids.length) return bad("Chưa chọn việc nào");
    if (act !== "done" && act !== "delete") return bad("Thao tác không hợp lệ");
    // D1: tối đa 100 tham số/câu lệnh → chia nhóm ≤ 90
    for (let i = 0; i < ids.length; i += 90) {
      const chunk = ids.slice(i, i + 90);
      const ph = chunk.map(() => "?").join(",");
      if (act === "delete") await run(d, "DELETE FROM tasks WHERE id IN (" + ph + ")", ...chunk);
      else {
        await run(d, "UPDATE tasks SET done = 1, done_at = ? WHERE done = 0 AND repeat IS NULL AND id IN (" + ph + ")", t, ...chunk);
        const rep = await all<{ id: string; due_at: number | null; repeat: Repeat }>(d, "SELECT id, due_at, repeat FROM tasks WHERE done = 0 AND repeat IS NOT NULL AND id IN (" + ph + ")", ...chunk);
        for (const r of rep) await run(d, "UPDATE tasks SET due_at = ?, reminded_at = NULL WHERE id = ?", nextRepeat(r.due_at ?? t, r.repeat, t), r.id);
      }
    }
    await audit(context, request, u.id, "task.bulk." + act, "task", undefined, { ids });
    return { ok: true, message: act === "delete" ? "Đã xoá " + ids.length + " việc" : "Đã xong " + ids.length + " việc" };
  }

  if (intent === "clearDone") {
    await run(d, "DELETE FROM tasks WHERE done = 1");
    await audit(context, request, u.id, "task.clearDone", "task");
    return { ok: true, message: "Đã xoá mọi việc đã xong" };
  }

  if (!id) return bad("Thiếu mã việc");
  const task = await one<Task>(d, "SELECT id, title, due_at, repeat, done, done_at, source FROM tasks WHERE id = ?", id);
  if (!task) return bad("Không tìm thấy việc");

  if (intent === "done") {
    if (task.repeat) {
      const next = nextRepeat(task.due_at ?? t, task.repeat, t);
      await run(d, "UPDATE tasks SET due_at = ?, done = 0, reminded_at = NULL WHERE id = ?", next, id);
      await audit(context, request, u.id, "task.done", "task", id, { next });
      return { ok: true, message: "Lần tới " + fmtDate(next) };
    }
    await run(d, "UPDATE tasks SET done = 1, done_at = ? WHERE id = ?", t, id);
    await audit(context, request, u.id, "task.done", "task", id);
    return { ok: true, message: "Đã xong" };
  }
  if (intent === "undo") {
    await run(d, "UPDATE tasks SET done = 0, done_at = NULL, reminded_at = NULL WHERE id = ?", id);
    await audit(context, request, u.id, "task.undo", "task", id);
    return { ok: true, message: "Đã mở lại" };
  }
  if (intent === "noRepeat") {
    await run(d, "UPDATE tasks SET repeat = NULL WHERE id = ?", id);
    await audit(context, request, u.id, "task.noRepeat", "task", id);
    return { ok: true, message: "Đã bỏ lặp" };
  }
  if (intent === "when") {
    const text = String(f.get("text") ?? "").trim();
    const w = parseDue(text, t);
    if (!w) return bad("Chưa hiểu giờ — thử “mai 9h” hoặc “mỗi ngày 8h”");
    await run(d, "UPDATE tasks SET due_at = ?, repeat = COALESCE(?, repeat), done = 0, done_at = NULL, reminded_at = NULL WHERE id = ?", w.at, w.repeat, id);
    await audit(context, request, u.id, "task.when", "task", id, { at: w.at, repeat: w.repeat });
    return { ok: true, message: "Nhắc lúc " + fmtDate(w.at) };
  }
  if (intent === "rename") {
    const title = String(f.get("title") ?? "").trim().slice(0, 300);
    if (!title) return bad("Tiêu đề không được trống");
    await run(d, "UPDATE tasks SET title = ? WHERE id = ?", title, id);
    await audit(context, request, u.id, "task.rename", "task", id);
    return { ok: true, message: "Đã đổi tên" };
  }
  if (intent === "delete") {
    await run(d, "DELETE FROM tasks WHERE id = ?", id);
    await audit(context, request, u.id, "task.delete", "task", id);
    return { ok: true, message: "Đã xoá việc" };
  }
  return bad("Thao tác không hợp lệ");
}

export const meta = () => [{ title: "Việc cần làm — CMS" }];

function useFetcherToast(f: ReturnType<typeof useFetcher>) {
  const dispatch = useAppDispatch();
  const r = f.data as { ok?: boolean; message?: string; error?: string } | undefined;
  const last = useRef<unknown>(null);
  useEffect(() => {
    if (f.state === "submitting" || !r || last.current === r) return;
    last.current = r;
    if (r.error) dispatch(actions.toast("error", r.error));
    else if (r.ok) dispatch(actions.toast("ok", r.message ?? "Đã lưu"));
  }, [r, f.state, dispatch]);
}

function Row({ t, now: nowTs, selected, onSelect, selectMode }: { t: Task; now: number; selected: boolean; onSelect: (v: boolean) => void; selectMode: boolean }) {
  const f = useFetcher();
  useFetcherToast(f);
  const [editing, setEditing] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const intent = f.formData ? String(f.formData.get("intent")) : null;
  const busy = f.state !== "idle";
  const optDone = intent === "done" ? !t.repeat : intent === "undo" ? false : !!t.done;
  const gone = intent === "delete";
  const late = taskState({ done: optDone ? 1 : 0, due_at: t.due_at }, nowTs) === "late";
  const submit = (o: Record<string, string>) => f.submit({ id: t.id, ...o }, { method: "post" });

  useEffect(() => {
    if (f.state === "idle" && f.data && !(f.data as { error?: string }).error) { setEditing(false); setRenaming(false); }
  }, [f.state, f.data]);

  return (
    <li className={"card p-3 transition-opacity " + (busy ? "opacity-50 " : "") + (gone ? "opacity-30 pointer-events-none" : "")}>
      <div className="flex items-start gap-2.5">
        {selectMode && (
          <label className="shrink-0 size-10 -m-1 grid place-items-center cursor-pointer">
            <input type="checkbox" aria-label="Chọn việc" className="size-5" checked={selected} onChange={(e) => onSelect(e.target.checked)} />
          </label>
        )}
        <button type="button" aria-label={optDone ? "Mở lại việc" : "Đánh dấu xong"}
          onClick={() => submit({ intent: optDone ? "undo" : "done" })}
          className="-m-1.5 grid size-11 shrink-0 place-items-center">
          <span className={"grid size-8 place-items-center rounded-full border-2 " + (optDone ? "bg-success border-success text-white" : "border-line")}>
            {optDone && <Icon name="check" size={16} strokeWidth={3} />}
          </span>
        </button>
        <div className="min-w-0 flex-1">
          {renaming ? (
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); submit({ intent: "rename", title: String(new FormData(e.currentTarget).get("title")) }); }}>
              <input name="title" className="input flex-1" defaultValue={t.title} autoFocus maxLength={300} />
              <button className="btn btn-primary min-h-11">Lưu</button>
            </form>
          ) : (
            <button type="button" onClick={() => setRenaming(true)} className={"text-left font-semibold leading-snug break-words " + (optDone ? "line-through text-muted" : "")}>{t.title}</button>
          )}
          <div className="flex flex-wrap items-center gap-1.5 mt-1 text-sm">
            <span className={late ? "text-danger font-bold" : "text-muted"}>
              {t.done && t.done_at && !t.repeat ? "Xong " + fmtDate(t.done_at) : t.due_at ? fmtDate(t.due_at) : "Chưa đặt giờ"}
            </span>
            {late && <Status s="late" />}
            {t.repeat && <span className="badge">{REPEAT_LABEL[t.repeat] ?? t.repeat}</span>}
            {t.source === "telegram" && <span className="badge">Telegram</span>}
          </div>
        </div>
      </div>
      <div className="mt-1 flex flex-wrap justify-end gap-1">
        <button type="button" className="btn btn-ghost min-h-11" aria-expanded={editing} onClick={() => setEditing(!editing)}>
          <Icon name="history" size={16} /> Đổi giờ nhắc
        </button>
        <button type="button" className="btn btn-ghost min-h-11 text-danger"
          onClick={() => { if (confirm("Xoá việc “" + t.title + "”?")) submit({ intent: "delete" }); }}>
          <Icon name="trash" size={16} /> Xoá
        </button>
      </div>
      {editing && (
        <div className="mt-1.5 grid gap-2">
          <div className="flex flex-wrap gap-1.5">
            {t.repeat && <button type="button" className="btn min-h-11" onClick={() => submit({ intent: "noRepeat" })}>Không lặp nữa</button>}
            {CHIPS.map((c) => <button key={c.value} type="button" className="btn min-h-11" onClick={() => submit({ intent: "when", text: c.value })}>{c.label}</button>)}
          </div>
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const v = inputRef.current?.value.trim(); if (v) submit({ intent: "when", text: v }); }}>
            <input ref={inputRef} className="input min-w-0 flex-1" placeholder="Vd: mai 9h, thứ 6 15h" enterKeyHint="done" />
            <button className="btn btn-primary min-h-11">Đặt giờ</button>
          </form>
        </div>
      )}
    </li>
  );
}

export default function Tasks() {
  const { tasks, f, now: nowTs, counts } = useLoaderData<typeof loader>();
  useActionToast();
  const [sp, setSp] = useSearchParams();
  const [sel, setSel] = useState<string[]>([]);
  const [selectMode, setSelectMode] = useState(false);
  const bulk = useFetcher();
  useFetcherToast(bulk);
  const clear = useFetcher();
  useFetcherToast(clear);
  const adding = useFetcher();
  useFetcherToast(adding);
  const addRef = useRef<HTMLFormElement>(null);

  useEffect(() => { setSel((s) => s.filter((id) => tasks.some((t) => t.id === id))); }, [tasks]);
  useEffect(() => { setSel([]); }, [f]);
  useEffect(() => {
    if (adding.state === "idle" && (adding.data as { ok?: boolean } | undefined)?.ok) addRef.current?.reset();
  }, [adding.state, adding.data]);

  const bulkIds = bulk.formData ? bulk.formData.getAll("ids").map(String) : [];
  const bulkDel = bulk.formData?.get("action") === "delete";
  const visible = tasks.filter((t) => !(bulkDel && bulkIds.includes(t.id)) && !(clear.formData && t.done));
  const doBulk = (action: "done" | "delete") => {
    if (action === "delete" && !confirm("Xoá " + sel.length + " việc đã chọn?")) return;
    const fd = new FormData();
    fd.set("intent", "bulk"); fd.set("action", action);
    sel.forEach((id) => fd.append("ids", id));
    bulk.submit(fd, { method: "post" });
    setSel([]);
  };

  const emptyText: Record<Filter, string> = {
    open: "Chưa có việc nào. Gõ vào ô phía trên để thêm.",
    late: "Không có việc nào quá hạn.",
    done: "Chưa có việc nào đã xong.",
    all: "Chưa có việc nào. Gõ vào ô phía trên để thêm.",
  };

  return (
    <>
      <PageHead title="Việc cần làm" />
      <adding.Form method="post" ref={addRef} className="card p-3 mb-3 flex gap-2">
        <input type="hidden" name="intent" value="add" />
        <input name="text" className="input flex-1 !text-base !py-3" maxLength={500} required enterKeyHint="send" autoComplete="off"
          placeholder="Vd: mai 9h gọi anh Vinh" />
        <button className="btn btn-primary min-h-11" disabled={adding.state !== "idle"} aria-label="Thêm việc"><Icon name="plus" size={18} /><span className="hidden sm:inline">Thêm</span></button>
      </adding.Form>

      <div role="tablist" className="grid grid-cols-4 gap-1 p-1 rounded-2xl bg-fill mb-3">
        {FILTERS.map((k) => (
          <button key={k} role="tab" aria-selected={f === k} type="button"
            onClick={() => { const n = new URLSearchParams(sp); if (k === "open") n.delete("f"); else n.set("f", k); setSp(n, { replace: true }); }}
            className={"min-h-11 rounded-xl px-1 py-2 text-xs sm:text-sm font-semibold leading-tight " + (f === k ? "bg-bg shadow-sm" : "text-muted")}>
            {TAB_LABEL[k]}
            <span className={"block font-bold " + (k === "late" && counts.late ? "text-danger" : "")}>{counts[k]}</span>
          </button>
        ))}
      </div>

      {f === "done" && counts.done > 0 && (
        <div className="mb-3">
          <button type="button" className="btn btn-danger min-h-11" disabled={clear.state !== "idle"}
            onClick={() => { if (confirm("Xoá tất cả " + counts.done + " việc đã xong?")) clear.submit({ intent: "clearDone" }, { method: "post" }); }}>
            <Icon name="trash" size={16} /> Xoá tất cả việc đã xong
          </button>
        </div>
      )}

      {visible.length === 0 ? (
        <div className="card p-8 text-center text-muted grid gap-2 justify-items-center">
          <Icon name={f === "late" || f === "done" ? "checkCircle" : "check"} size={36} />
          <p className="max-w-sm">{emptyText[f]}</p>
        </div>
      ) : (
        <>
          <div className="flex justify-end mb-2">
            <button type="button" className={"btn min-h-11 " + (selectMode ? "btn-primary" : "")} aria-pressed={selectMode}
              onClick={() => { setSelectMode(!selectMode); setSel([]); }}>
              <Icon name="check" size={16} /> {selectMode ? "Xong chọn" : "Chọn nhiều"}
            </button>
          </div>
          <ul className={"grid gap-2 " + (sel.length ? "pb-24" : "")}>
            {visible.map((t) => (
              <Row key={t.id} t={t} now={nowTs} selected={sel.includes(t.id)} selectMode={selectMode}
                onSelect={(v) => setSel((s) => (v ? [...s, t.id] : s.filter((x) => x !== t.id)))} />
            ))}
          </ul>
        </>
      )}

      {sel.length > 0 && (
        <div className="fixed bottom-0 inset-x-0 lg:left-[248px] z-30 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-bg border-t border-line flex gap-2 justify-center">
          <button type="button" className="btn btn-primary flex-1 sm:flex-none" onClick={() => doBulk("done")}><Icon name="check" size={16} /> Xong ({sel.length})</button>
          <button type="button" className="btn btn-danger flex-1 sm:flex-none" onClick={() => doBulk("delete")}><Icon name="trash" size={16} /> Xoá ({sel.length})</button>
          <button type="button" className="btn min-h-11" title="Bỏ chọn" aria-label="Bỏ chọn" onClick={() => setSel([])}><Icon name="close" size={16} /><span className="sr-only">Bỏ chọn</span></button>
        </div>
      )}
    </>
  );
}
