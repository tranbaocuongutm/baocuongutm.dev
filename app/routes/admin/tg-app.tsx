// Mini App quản trị mở trong Telegram (nút "Quản trị" chỉ đặt cho chat của người quản trị).
// Trang không chứa dữ liệu: mọi dữ liệu lấy qua /api/tg-app bằng initData đã ký → người lạ mở link cũng chỉ thấy màn hình khoá.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Route } from "./+types/tg-app";
import {
  BarChart3, Bell, Check, ChevronRight, Clock, FileText, Globe, Inbox, Lock, Mail, Plus, RefreshCw, Repeat, Rocket, Send, Settings2, Sparkles, Trash2, Undo2, Users,
} from "lucide-react";
import { fmtDateTime } from "~/lib/time";

export const meta: Route.MetaFunction = () => [{ title: "Quản trị · baocuongutm.dev" }, { name: "robots", content: "noindex, nofollow" }];

type TG = {
  initData: string; colorScheme: "light" | "dark"; version: string;
  ready(): void; expand(): void; disableVerticalSwipes?(): void;
  setHeaderColor?(c: string): void; setBackgroundColor?(c: string): void; setBottomBarColor?(c: string): void;
  BackButton: { show(): void; hide(): void; onClick(f: () => void): void; offClick(f: () => void): void };
  HapticFeedback?: { impactOccurred(s: "light" | "medium" | "heavy" | "soft" | "rigid"): void; notificationOccurred(t: "success" | "error" | "warning"): void; selectionChanged(): void };
  showConfirm?(msg: string, cb: (ok: boolean) => void): void;
  openLink?(url: string): void;
  isVersionAtLeast?(v: string): boolean;
};
const tg = (): TG | undefined => (typeof window !== "undefined" ? (window as unknown as { Telegram?: { WebApp?: TG } }).Telegram?.WebApp : undefined);
const haptic = (k: "ok" | "err" | "tap") => {
  const h = tg()?.HapticFeedback;
  if (!h) return;
  try { if (k === "tap") h.selectionChanged(); else h.notificationOccurred(k === "ok" ? "success" : "error"); } catch { /* bản cũ */ }
};
const confirmTg = (msg: string) => new Promise<boolean>((res) => {
  const t = tg();
  if (t?.showConfirm && t.isVersionAtLeast?.("6.2")) t.showConfirm(msg, res); else res(window.confirm(msg));
});

type Stats = { posts: Record<string, number>; leads: number; leadsWeek: number; unread: number; tasks: number; late: number; needEn: number };
type Auto = { translate: boolean; notes: boolean; digest: boolean; remind: boolean };
type Boot = { me: { name: string; role: "owner" | "editor" }; site: string; auto: Auto; lastCron: number | null; ai: boolean; stats: Stats };
type Post = { id: string; status: string; title: string; slug: string; excerpt: string | null; published_at: number | null; updated_at: number; cover: string | null; en: boolean };
type Task = { id: string; title: string; due_at: number | null; repeat: string | null; done: number };
type Lead = { id: string; name: string; email: string | null; phone: string | null; stage: string; created_at: number; msg: string | null };
type MailRow = { id: string; from_addr: string; subject: string; text: string; is_read: number; created_at: number };
type Tab = "home" | "posts" | "tasks" | "people" | "auto";

const STATUS: Record<string, [string, string]> = {
  draft: ["Nháp", "var(--hint)"], review: ["Chờ duyệt", "#e6a700"], scheduled: ["Hẹn giờ", "#2f80ed"], published: ["Đã đăng", "#18a957"], archived: ["Lưu trữ", "var(--hint)"],
};
const REPEAT: Record<string, string> = { daily: "hằng ngày", weekly: "hằng tuần", monthly: "hằng tháng" };
const QUICK_WHEN = ["20h hôm nay", "mai 8h", "mai 20h", "thứ 7 9h"];

export default function TgApp() {
  const [state, setState] = useState<"loading" | "ok" | "locked" | "outside">("loading");
  const [boot, setBoot] = useState<Boot | null>(null);
  const [tab, setTab] = useState<Tab>("home");
  const [toast, setToast] = useState<{ text: string; bad?: boolean } | null>(null);
  const init = useRef("");

  const api = useCallback(async <T,>(op: string, data: Record<string, unknown> = {}): Promise<T> => {
    const r = await fetch("/api/tg-app", { method: "POST", headers: { "content-type": "application/json", "x-tg-init": init.current }, body: JSON.stringify({ op, ...data }) });
    const j = await r.json().catch(() => ({ error: "Lỗi mạng" }));
    if (r.status === 401 || r.status === 403) setState("locked");
    if (!r.ok) throw new Error(j.error ?? "Có lỗi");
    return j as T;
  }, []);

  const say = useCallback((text: string, bad = false) => { setToast({ text, bad }); haptic(bad ? "err" : "ok"); setTimeout(() => setToast(null), 2600); }, []);

  const reload = useCallback(async () => { try { setBoot(await api<Boot>("boot")); setState("ok"); } catch { /* khoá đã đặt */ } }, [api]);

  useEffect(() => {
    let tries = 0;
    const start = () => {
      const t = tg();
      if (!t) { if (tries++ < 40) return void setTimeout(start, 50); return setState("outside"); }
      t.ready(); t.expand(); t.disableVerticalSwipes?.();
      try { t.setHeaderColor?.("bg_color"); t.setBackgroundColor?.("bg_color"); t.setBottomBarColor?.("secondary_bg_color"); } catch { /* bản cũ */ }
      init.current = t.initData;
      if (!t.initData) return setState("outside");
      reload();
    };
    start();
  }, [reload]);

  return (
    <div className="tga">
      <style>{CSS}</style>
      <script src="https://telegram.org/js/telegram-web-app.js" />
      {state === "loading" && <div className="center"><div className="spin" /></div>}
      {state === "outside" && <Locked title="Mở trong Telegram" text="Trang này là app quản trị, chỉ mở được từ bot baocuongutm.dev trong Telegram." />}
      {state === "locked" && <Locked title="Chỉ dành cho quản trị viên" text="Tài khoản Telegram này chưa được cấp quyền quản trị site." />}
      {state === "ok" && boot && (
        <>
          <main className="page">
            {tab === "home" && <Home boot={boot} go={setTab} reload={reload} />}
            {tab === "posts" && <Posts api={api} say={say} boot={boot} reload={reload} />}
            {tab === "tasks" && <Tasks api={api} say={say} />}
            {tab === "people" && <People api={api} />}
            {tab === "auto" && <AutoView api={api} say={say} boot={boot} setBoot={setBoot} />}
          </main>
          <nav className="tabs">
            {([["home", BarChart3, "Tổng quan"], ["posts", FileText, "Bài viết"], ["tasks", Check, "Việc"], ["people", Users, "Khách"], ["auto", Settings2, "Tự động"]] as const).map(([k, I, l]) => (
              <button key={k} className={tab === k ? "on" : ""} onClick={() => { haptic("tap"); setTab(k); }}>
                <I size={20} />
                <span>{l}</span>
                {k === "tasks" && boot.stats.late > 0 && <i className="dot" />}
              </button>
            ))}
          </nav>
        </>
      )}
      {toast && <div className={`toast ${toast.bad ? "bad" : ""}`}>{toast.text}</div>}
    </div>
  );
}

function Locked({ title, text }: { title: string; text: string }) {
  return <div className="center col"><div className="lock"><Lock size={28} /></div><h1>{title}</h1><p className="hint">{text}</p></div>;
}

type Api = <T>(op: string, data?: Record<string, unknown>) => Promise<T>;
type Say = (t: string, bad?: boolean) => void;

// ───────── Tổng quan ─────────
function Home({ boot, go, reload }: { boot: Boot; go: (t: Tab) => void; reload: () => void }) {
  const s = boot.stats, p = s.posts;
  const card = (label: string, value: number, sub: string, tab: Tab, Icon: typeof FileText, warn = false) => (
    <button className="stat" onClick={() => { haptic("tap"); go(tab); }}>
      <Icon size={18} className={warn ? "warn" : "accent"} />
      <b>{value}</b><span>{label}</span><small>{sub}</small>
    </button>
  );
  return (
    <>
      <header className="head">
        <div><small className="hint">Xin chào</small><h1>{boot.me.name}</h1></div>
        <button className="icon" aria-label="Làm mới" onClick={() => { haptic("tap"); reload(); }}><RefreshCw size={18} /></button>
      </header>
      <div className="grid">
        {card("Bài đã đăng", p.published ?? 0, `${(p.draft ?? 0) + (p.review ?? 0)} nháp · ${p.scheduled ?? 0} hẹn giờ`, "posts", FileText)}
        {card("Việc đang mở", s.tasks, s.late ? `${s.late} quá hạn` : "không có việc trễ", "tasks", Check, s.late > 0)}
        {card("Khách", s.leads, `${s.leadsWeek} mới trong 7 ngày`, "people", Users)}
        {card("Thư chưa đọc", s.unread, "hello@baocuongutm.dev", "people", Mail, s.unread > 0)}
      </div>
      {s.needEn > 0 && <p className="note"><Globe size={16} /> {s.needEn} bài đang chờ AI dịch sang tiếng Anh (2 bài mỗi 5 phút).</p>}
      <h2>Làm nhanh</h2>
      <div className="list">
        <button className="row" onClick={() => go("posts")}><Sparkles size={18} className="accent" /><span>Viết bài mới từ ý tưởng</span><ChevronRight size={16} className="hint" /></button>
        <button className="row" onClick={() => go("tasks")}><Plus size={18} className="accent" /><span>Thêm việc, đặt nhắc lịch</span><ChevronRight size={16} className="hint" /></button>
        <button className="row" onClick={() => tg()?.openLink?.(`${boot.site}/admin`)}><Globe size={18} className="accent" /><span>Mở trang quản trị đầy đủ</span><ChevronRight size={16} className="hint" /></button>
      </div>
    </>
  );
}

// ───────── Bài viết ─────────
function Posts({ api, say, boot, reload }: { api: Api; say: Say; boot: Boot; reload: () => void }) {
  const [filter, setFilter] = useState("all");
  const [items, setItems] = useState<Post[] | null>(null);
  const [open, setOpen] = useState<Post | null>(null);
  const [idea, setIdea] = useState("");
  const [writing, setWriting] = useState(false);
  const load = useCallback(() => { api<{ items: Post[] }>("posts", { filter }).then((r) => setItems(r.items)).catch(() => setItems([])); }, [api, filter]);
  useEffect(load, [load]);

  const write = async () => {
    if (writing || idea.trim().length < 5) return;
    setWriting(true);
    try {
      const r = await api<{ id: string; title: string }>("newPost", { idea });
      setIdea(""); say(`Đã viết nháp: ${r.title}`); setFilter("draft"); load(); reload();
    } catch (e) { say((e as Error).message, true); } finally { setWriting(false); }
  };

  return (
    <>
      <h1 className="title">Bài viết</h1>
      {boot.ai && (
        <div className="card compose">
          <textarea rows={3} placeholder="Ý tưởng bài mới… vd: 5 sai lầm khi mở quán cà phê nhỏ" value={idea} onChange={(e) => setIdea(e.target.value)} maxLength={3000} />
          <button className="btn" disabled={writing || idea.trim().length < 5} onClick={write}>
            {writing ? <><span className="spin sm" /> AI đang viết (20–40 giây)…</> : <><Sparkles size={16} /> AI viết nháp</>}
          </button>
        </div>
      )}
      <div className="chips">
        {[["all", "Tất cả"], ["draft", "Nháp"], ["scheduled", "Hẹn giờ"], ["published", "Đã đăng"]].map(([k, l]) => (
          <button key={k} className={filter === k ? "on" : ""} onClick={() => { haptic("tap"); setFilter(k); }}>{l}</button>
        ))}
      </div>
      {!items ? <div className="center sm"><div className="spin" /></div> : !items.length ? <p className="hint pad">Chưa có bài nào ở mục này.</p> : (
        <div className="list">
          {items.map((p) => (
            <button key={p.id} className="row post" onClick={() => { haptic("tap"); setOpen(p); }}>
              {p.cover ? <img src={p.cover} alt="" loading="lazy" /> : <div className="ph"><FileText size={18} /></div>}
              <div className="grow">
                <b className="clamp">{p.title}</b>
                <small><i style={{ background: STATUS[p.status]?.[1] }} />{STATUS[p.status]?.[0]}
                  {p.status === "scheduled" && p.published_at ? ` · ${fmtDateTime(p.published_at)}` : ""}{p.en ? " · EN" : ""}</small>
              </div>
            </button>
          ))}
        </div>
      )}
      {open && <PostSheet post={open} boot={boot} api={api} say={say} close={() => setOpen(null)} done={() => { setOpen(null); load(); reload(); }} />}
    </>
  );
}

function PostSheet({ post, boot, api, say, close, done }: { post: Post; boot: Boot; api: Api; say: Say; close: () => void; done: () => void }) {
  const owner = boot.me.role === "owner";
  const [when, setWhen] = useState("");
  const [preview, setPreview] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  useBack(close);
  useEffect(() => {
    if (!when.trim()) return setPreview(null);
    const h = setTimeout(() => api<{ at: number | null }>("when", { text: when }).then((r) => setPreview(r.at)).catch(() => setPreview(null)), 250);
    return () => clearTimeout(h);
  }, [when, api]);
  const act = async (op: string, extra: Record<string, unknown> = {}, ok = "Xong") => {
    setBusy(true);
    try { await api(op, { id: post.id, ...extra }); say(ok); done(); } catch (e) { say((e as Error).message, true); } finally { setBusy(false); }
  };
  const url = `${boot.site}/blog/${post.slug}`;
  return (
    <Sheet close={close}>
      <h3>{post.title}</h3>
      <p className="hint small"><i className="tag" style={{ background: STATUS[post.status]?.[1] }} /> {STATUS[post.status]?.[0]}
        {post.published_at ? ` · ${fmtDateTime(post.published_at)}` : ""}</p>
      {post.excerpt && <p className="small">{post.excerpt}</p>}
      {owner && post.status !== "published" && (
        <>
          <button className="btn" disabled={busy} onClick={async () => { if (await confirmTg("Đăng bài này ngay?")) act("publish", {}, "Đã đăng 🚀"); }}><Rocket size={16} /> Đăng ngay</button>
          <div className="when">
            <label className="small hint"><Clock size={14} /> Hẹn giờ đăng</label>
            <div className="chips">{QUICK_WHEN.map((w) => <button key={w} className={when === w ? "on" : ""} onClick={() => setWhen(w)}>{w}</button>)}</div>
            <div className="inrow">
              <input value={when} onChange={(e) => setWhen(e.target.value)} placeholder="vd: mai 8h30, 15/12 9:00" inputMode="text" />
              <button className="btn sm" disabled={busy || !preview} onClick={() => act("schedule", { when }, "Đã hẹn giờ ⏰")}>Hẹn</button>
            </div>
            {when && <small className={preview ? "ok" : "hint"}>{preview ? `→ ${fmtDateTime(preview)}` : "Chưa hiểu thời điểm này"}</small>}
          </div>
        </>
      )}
      <div className="actions">
        {post.status === "scheduled" && <button className="ghost" disabled={busy} onClick={() => act("draft", {}, "Đã về nháp")}><Undo2 size={16} /> Huỷ hẹn</button>}
        <button className="ghost" onClick={() => tg()?.openLink?.(post.status === "published" ? url : `${boot.site}/admin/posts/${post.id}`)}>
          <Globe size={16} /> {post.status === "published" ? "Xem bài" : "Sửa trên web"}
        </button>
        {owner && post.status !== "archived" && <button className="ghost danger" disabled={busy} onClick={async () => { if (await confirmTg("Lưu trữ bài này? Bài sẽ ẩn khỏi site.")) act("archive", {}, "Đã lưu trữ"); }}><Trash2 size={16} /> Lưu trữ</button>}
      </div>
    </Sheet>
  );
}

// ───────── Việc cần làm ─────────
function Tasks({ api, say }: { api: Api; say: Say }) {
  const [items, setItems] = useState<Task[] | null>(null);
  const [text, setText] = useState("");
  const [parsed, setParsed] = useState<{ at: number | null; repeat: string | null } | null>(null);
  const [open, setOpen] = useState<Task | null>(null);
  const load = useCallback(() => { api<{ items: Task[] }>("tasks").then((r) => setItems(r.items)).catch(() => setItems([])); }, [api]);
  useEffect(load, [load]);
  useEffect(() => {
    if (!text.trim()) return setParsed(null);
    const h = setTimeout(() => api<{ at: number | null; repeat: string | null }>("when", { text }).then(setParsed).catch(() => setParsed(null)), 250);
    return () => clearTimeout(h);
  }, [text, api]);

  const add = async () => {
    if (!text.trim()) return;
    try { await api("addTask", { text }); setText(""); say("Đã thêm việc"); load(); } catch (e) { say((e as Error).message, true); }
  };
  const toggle = async (t: Task) => {
    try { const r = await api<{ next?: number }>("taskDone", { id: t.id }); say(r.next ? `Xong! Lần tới ${fmtDateTime(r.next)}` : t.done ? "Đã mở lại" : "Xong 🎉"); load(); } catch (e) { say((e as Error).message, true); }
  };
  const now = Date.now() / 1000;
  const open_ = items?.filter((t) => !t.done) ?? [];
  const done = items?.filter((t) => t.done) ?? [];

  return (
    <>
      <h1 className="title">Việc cần làm</h1>
      <div className="card compose">
        <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} placeholder="vd: mai 9h gọi anh Vinh · mỗi ngày 8h đọc tin" />
        <div className="inrow between">
          <small className={parsed?.at ? "ok" : "hint"}>
            {parsed?.at ? <><Bell size={13} /> Nhắc {fmtDateTime(parsed.at)}{parsed.repeat ? ` · ${REPEAT[parsed.repeat]}` : ""}</> : "Ghi giờ trong câu để bot nhắc đúng lúc"}
          </small>
          <button className="btn sm" disabled={!text.trim()} onClick={add}><Plus size={16} /> Thêm</button>
        </div>
      </div>
      {!items ? <div className="center sm"><div className="spin" /></div> : (
        <>
          {!open_.length && <p className="hint pad">🎉 Không còn việc nào.</p>}
          <div className="list">
            {open_.map((t) => (
              <div key={t.id} className="row task">
                <button className="check" aria-label="Xong" onClick={() => toggle(t)} />
                <button className="grow txt" onClick={() => setOpen(t)}>
                  <span>{t.title}</span>
                  {t.due_at && <small className={t.due_at < now ? "late" : "hint"}>{t.repeat ? <Repeat size={12} /> : <Clock size={12} />} {fmtDateTime(t.due_at)}{t.repeat ? ` · ${REPEAT[t.repeat]}` : ""}</small>}
                </button>
              </div>
            ))}
          </div>
          {done.length > 0 && <>
            <h2>Đã xong (3 ngày qua)</h2>
            <div className="list dim">
              {done.map((t) => <div key={t.id} className="row task"><button className="check on" aria-label="Mở lại" onClick={() => toggle(t)}><Check size={14} /></button><span className="grow strike">{t.title}</span></div>)}
            </div>
          </>}
        </>
      )}
      {open && <TaskSheet task={open} api={api} say={say} close={() => setOpen(null)} done={() => { setOpen(null); load(); }} />}
    </>
  );
}

function TaskSheet({ task, api, say, close, done }: { task: Task; api: Api; say: Say; close: () => void; done: () => void }) {
  const [when, setWhen] = useState("");
  useBack(close);
  const act = async (op: string, extra: Record<string, unknown> = {}, ok = "Xong") => {
    try { await api(op, { id: task.id, ...extra }); say(ok); done(); } catch (e) { say((e as Error).message, true); }
  };
  return (
    <Sheet close={close}>
      <h3>{task.title}</h3>
      <p className="hint small">{task.due_at ? `Nhắc lúc ${fmtDateTime(task.due_at)}${task.repeat ? ` · ${REPEAT[task.repeat]}` : ""}` : "Chưa đặt giờ nhắc"}</p>
      <label className="small hint"><Clock size={14} /> Đổi giờ nhắc</label>
      <div className="chips">{["+1h", "20h hôm nay", "mai 8h", "mỗi ngày 8h"].map((w) => (
        <button key={w} onClick={() => act("taskWhen", { when: w === "+1h" ? "+1h" : w }, "Đã đổi giờ")}>{w}</button>
      ))}</div>
      <div className="inrow">
        <input value={when} onChange={(e) => setWhen(e.target.value)} placeholder="vd: thứ 6 14h" />
        <button className="btn sm" disabled={!when.trim()} onClick={() => act("taskWhen", { when }, "Đã đổi giờ")}>Đặt</button>
      </div>
      <div className="actions">
        <button className="ghost" onClick={() => act("taskDone", {}, "Xong 🎉")}><Check size={16} /> Xong</button>
        <button className="ghost danger" onClick={async () => { if (await confirmTg("Xoá việc này?")) act("taskDelete", {}, "Đã xoá"); }}><Trash2 size={16} /> Xoá</button>
      </div>
    </Sheet>
  );
}

// ───────── Khách & thư ─────────
function People({ api }: { api: Api }) {
  const [view, setView] = useState<"leads" | "mail">("leads");
  const [leads, setLeads] = useState<Lead[] | null>(null);
  const [mail, setMail] = useState<MailRow[] | null>(null);
  useEffect(() => {
    if (view === "leads" && !leads) api<{ items: Lead[] }>("leads").then((r) => setLeads(r.items)).catch(() => setLeads([]));
    if (view === "mail" && !mail) api<{ items: MailRow[] }>("mail").then((r) => setMail(r.items)).catch(() => setMail([]));
  }, [view, api, leads, mail]);
  const list = view === "leads" ? leads : mail;
  return (
    <>
      <h1 className="title">Khách &amp; thư</h1>
      <div className="seg">
        <button className={view === "leads" ? "on" : ""} onClick={() => setView("leads")}><Users size={16} /> Khách</button>
        <button className={view === "mail" ? "on" : ""} onClick={() => setView("mail")}><Inbox size={16} /> Thư</button>
      </div>
      {!list ? <div className="center sm"><div className="spin" /></div> : !list.length ? <p className="hint pad">Chưa có gì ở đây.</p> : (
        <div className="list">
          {view === "leads" ? leads!.map((l) => (
            <div key={l.id} className="row block">
              <div className="inrow between"><b>{l.name}</b><small className="hint">{fmtDateTime(l.created_at)}</small></div>
              <div className="inrow">
                {l.phone && <a className="pill" href={`tel:${l.phone}`}>📞 {l.phone}</a>}
                {l.email && <a className="pill" href={`mailto:${l.email}`}>✉️ {l.email}</a>}
              </div>
              {l.msg && <p className="small">{l.msg}</p>}
            </div>
          )) : mail!.map((m) => (
            <div key={m.id} className="row block">
              <div className="inrow between"><b className={m.is_read ? "" : "unread"}>{m.subject || "(không tiêu đề)"}</b><small className="hint">{fmtDateTime(m.created_at)}</small></div>
              <small className="hint">{m.from_addr}</small>
              <p className="small clamp3">{m.text}</p>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

// ───────── Tự động ─────────
function AutoView({ api, say, boot, setBoot }: { api: Api; say: Say; boot: Boot; setBoot: (b: Boot) => void }) {
  const owner = boot.me.role === "owner";
  const rows: [keyof Auto, string, string][] = [
    ["translate", "Dịch sang tiếng Anh", "Bài đã đăng chưa có bản EN → AI dịch kèm SEO, 2 bài mỗi 5 phút"],
    ["notes", "Lời bình của tác giả", "AI soạn lời bình cho bài chưa có"],
    ["remind", "Nhắc việc", "Gửi tin nhắc đúng giờ, việc lặp tự chuyển lần kế tiếp"],
    ["digest", "Bản tin 8:00 sáng", "Tổng quan, việc hôm nay và bài sắp đăng"],
  ];
  const flip = async (k: keyof Auto) => {
    if (!owner) return say("Chỉ chủ site được đổi.", true);
    try { const r = await api<{ auto: Auto }>("toggleAuto", { key: k }); setBoot({ ...boot, auto: r.auto }); haptic("tap"); } catch (e) { say((e as Error).message, true); }
  };
  return (
    <>
      <h1 className="title">Việc tự động</h1>
      <p className="hint small pad0">Chạy mỗi 5 phút · lần gần nhất {boot.lastCron ? fmtDateTime(boot.lastCron) : "—"}</p>
      <div className="list">
        {rows.map(([k, t, d]) => (
          <button key={k} className="row" onClick={() => flip(k)} disabled={!owner}>
            <div className="grow"><b>{t}</b><small className="hint">{d}</small></div>
            <span className={`sw ${boot.auto[k] ? "on" : ""}`} role="switch" aria-checked={boot.auto[k]} />
          </button>
        ))}
        <div className="row"><div className="grow"><b>Đăng bài hẹn giờ</b><small className="hint">Luôn bật · bot báo khi bài lên sóng</small></div><Send size={16} className="accent" /></div>
      </div>
      <p className="hint small pad0">Quyền của bạn: {owner ? "chủ site" : "biên tập viên"}. Mời thêm người quản trị bằng lệnh /invite trong chat với bot.</p>
    </>
  );
}

// ───────── Khung dùng chung ─────────
function Sheet({ close, children }: { close: () => void; children: React.ReactNode }) {
  return (
    <div className="sheet-bg" onClick={close}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="grab" />
        {children}
      </div>
    </div>
  );
}

/** Nút Back của Telegram đóng bảng đang mở */
function useBack(onBack: () => void) {
  const cb = useMemo(() => onBack, [onBack]);
  useEffect(() => {
    const b = tg()?.BackButton;
    if (!b) return;
    b.show(); b.onClick(cb);
    return () => { b.offClick(cb); b.hide(); };
  }, [cb]);
}

const CSS = `
.tga{--bg:var(--tg-theme-bg-color,#fff);--bg2:var(--tg-theme-secondary-bg-color,#f2f2f7);--sec:var(--tg-theme-section-bg-color,var(--bg));--tx:var(--tg-theme-text-color,#111);--hint:var(--tg-theme-hint-color,#8a8a8e);--acc:var(--tg-theme-button-color,#ff6a3d);--acctx:var(--tg-theme-button-text-color,#fff);--link:var(--tg-theme-link-color,#ff6a3d);--sep:var(--tg-theme-section-separator-color,rgba(127,127,127,.18));--red:var(--tg-theme-destructive-text-color,#e5484d);
  position:fixed;inset:0;background:var(--bg2);color:var(--tx);font:15px/1.4 -apple-system,system-ui,"Segoe UI",Roboto,sans-serif;-webkit-tap-highlight-color:transparent;overflow:hidden;display:flex;flex-direction:column}
.tga *{box-sizing:border-box}:where(.tga) button{font:inherit;color:inherit;background:none;border:0;padding:0;cursor:pointer;text-align:left}
:where(.tga) input,:where(.tga) textarea{font:inherit;color:var(--tx);background:var(--bg2);border:1px solid var(--sep);border-radius:12px;padding:10px 12px;width:100%;outline:none;resize:none}
.tga input:focus,.tga textarea:focus{border-color:var(--acc)}
.page{flex:1;overflow-y:auto;padding:calc(var(--tg-content-safe-area-inset-top,0px) + 14px) 14px 90px;-webkit-overflow-scrolling:touch}
.head{display:flex;align-items:center;justify-content:space-between;margin-bottom:14px}.head h1{margin:0;font-size:22px}
.title{font-size:24px;margin:2px 2px 12px}.tga h2{font-size:13px;text-transform:uppercase;letter-spacing:.04em;color:var(--hint);margin:20px 6px 8px;font-weight:600}
.tga h3{margin:4px 0 6px;font-size:18px}
.hint{color:var(--hint)}.small{font-size:13px}.pad{padding:18px 6px}.pad0{margin:4px 6px 10px}.accent{color:var(--acc)}.warn{color:#e6a700}.ok{color:#18a957}.late{color:var(--red)}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.stat{background:var(--sec);border-radius:16px;padding:14px;display:flex;flex-direction:column;gap:2px;min-height:112px}
.stat b{font-size:28px;line-height:1.1;margin-top:6px}.stat span{font-weight:600;font-size:14px}.stat small{color:var(--hint);font-size:12px}
.note{display:flex;gap:8px;align-items:center;background:var(--sec);border-radius:14px;padding:10px 12px;margin:12px 0 0;font-size:13px}
.list{background:var(--sec);border-radius:16px;overflow:hidden}.list.dim{opacity:.7}
.row{display:flex;align-items:center;gap:12px;padding:12px 14px;width:100%;border-bottom:1px solid var(--sep);min-height:52px}.row:last-child{border-bottom:0}
.row.block{flex-direction:column;align-items:stretch;gap:6px}
.row .grow{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}.row small{font-size:12px;display:flex;align-items:center;gap:5px}
.row.post img,.row.post .ph{width:52px;height:52px;border-radius:10px;object-fit:cover;flex:none;background:var(--bg2);display:grid;place-items:center;color:var(--hint)}
.row small i{width:7px;height:7px;border-radius:50%;display:inline-block}
.clamp{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-weight:600}.clamp3{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;margin:2px 0 0}
.chips{display:flex;gap:8px;overflow-x:auto;padding:2px 0 10px;scrollbar-width:none}.chips::-webkit-scrollbar{display:none}
.chips button{flex:none;padding:7px 14px;border-radius:999px;background:var(--sec);font-size:14px;border:1px solid var(--sep)}
.chips button.on{background:var(--acc);color:var(--acctx);border-color:transparent}
.seg{display:flex;background:var(--sec);border-radius:12px;padding:3px;margin-bottom:12px}.seg button{flex:1;display:flex;gap:6px;justify-content:center;align-items:center;padding:8px;border-radius:9px;font-weight:600;color:var(--hint)}.seg button.on{background:var(--bg);color:var(--tx);box-shadow:0 1px 3px rgba(0,0,0,.08)}
.card{background:var(--sec);border-radius:16px;padding:12px;margin-bottom:12px;display:flex;flex-direction:column;gap:10px}
.btn{display:flex;gap:8px;align-items:center;justify-content:center;background:var(--acc);color:var(--acctx)!important;border-radius:12px;padding:12px 16px;font-weight:600;width:100%;text-align:center!important}
.btn.sm{width:auto;padding:9px 14px;flex:none}.btn:disabled{opacity:.45}
.inrow{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.inrow input{flex:1;min-width:0}.between{justify-content:space-between;flex-wrap:nowrap}
.pill{font-size:13px;background:var(--bg2);padding:4px 10px;border-radius:999px;color:var(--link);text-decoration:none}
.unread{color:var(--link)}.strike{text-decoration:line-through;color:var(--hint)}
.task .check{width:24px;height:24px;border-radius:50%;border:2px solid var(--hint);flex:none;display:grid;place-items:center}.task .check.on{background:var(--acc);border-color:var(--acc);color:var(--acctx)}
.task .txt{display:flex;flex-direction:column;gap:2px;align-items:flex-start}
.sw{width:46px;height:28px;border-radius:999px;background:var(--sep);position:relative;flex:none;transition:.2s}.sw:after{content:"";position:absolute;top:3px;left:3px;width:22px;height:22px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.25);transition:.2s}
.sw.on{background:#34c759}.sw.on:after{left:21px}
.tabs{position:fixed;left:0;right:0;bottom:0;display:flex;background:var(--bg);border-top:1px solid var(--sep);padding:6px 4px calc(6px + var(--tg-safe-area-inset-bottom,0px) + env(safe-area-inset-bottom,0px))}
.tabs button{flex:1;display:flex;flex-direction:column;align-items:center;gap:2px;font-size:11px;color:var(--hint);padding:4px 0;position:relative;text-align:center}
.tabs button.on{color:var(--acc)}.tabs .dot{position:absolute;top:2px;right:calc(50% - 16px);width:8px;height:8px;border-radius:50%;background:var(--red)}
.icon{width:38px;height:38px;border-radius:50%;background:var(--sec);display:grid;place-items:center}
.sheet-bg{position:fixed;inset:0;background:rgba(0,0,0,.4);display:flex;align-items:flex-end;z-index:20;animation:fade .15s}
.sheet{background:var(--bg);width:100%;max-height:88%;overflow-y:auto;border-radius:20px 20px 0 0;padding:8px 16px calc(18px + var(--tg-safe-area-inset-bottom,0px) + env(safe-area-inset-bottom,0px));display:flex;flex-direction:column;gap:10px;animation:up .22s ease-out}
.grab{width:38px;height:5px;border-radius:3px;background:var(--sep);margin:2px auto 6px}
.when{display:flex;flex-direction:column;gap:8px;background:var(--bg2);border-radius:14px;padding:12px}.when .chips button{background:var(--bg)}
.when label,.sheet label{display:flex;gap:6px;align-items:center}
.actions{display:flex;gap:8px;flex-wrap:wrap}.ghost{flex:1;min-width:120px;display:flex;gap:6px;justify-content:center;align-items:center;padding:11px;border-radius:12px;background:var(--bg2);font-weight:600;color:var(--link)!important;text-align:center!important}.ghost.danger{color:var(--red)!important}
.tag{width:8px;height:8px;border-radius:50%;display:inline-block}
.toast{position:fixed;left:16px;right:16px;bottom:calc(80px + var(--tg-safe-area-inset-bottom,0px));background:rgba(30,30,30,.92);color:#fff;padding:12px 14px;border-radius:12px;font-size:14px;z-index:30;animation:up .2s}.toast.bad{background:var(--red)}
.center{flex:1;display:grid;place-items:center;padding:30px;text-align:center}.center.sm{padding:24px}.center.col{display:flex;flex-direction:column;justify-content:center;gap:6px}.center h1{font-size:20px;margin:8px 0 0}
.lock{width:64px;height:64px;border-radius:50%;background:var(--sec);display:grid;place-items:center;color:var(--hint)}
.spin{width:26px;height:26px;border-radius:50%;border:3px solid var(--sep);border-top-color:var(--acc);animation:rot .8s linear infinite}.spin.sm{width:16px;height:16px;border-width:2px;border-color:rgba(255,255,255,.4);border-top-color:#fff}
@keyframes rot{to{transform:rotate(360deg)}}@keyframes up{from{transform:translateY(24px);opacity:0}}@keyframes fade{from{opacity:0}}
`;
