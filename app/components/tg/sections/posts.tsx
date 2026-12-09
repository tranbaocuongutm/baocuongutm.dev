import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Archive, Check, CheckSquare, ChevronRight, Clock, Eye, FilePlus, FileText, Globe, Image as ImageIcon, Languages, Layers, Rocket, Search, Sparkles, Square, Trash2, Undo2, Upload, X,
} from "lucide-react";
import { fmtDateTime } from "~/lib/time";
import { localePath } from "~/lib/i18n";
import { renderMarkdown } from "~/lib/markdown";
import { slugify } from "~/lib/slug";
import {
  ApiError, Empty, ErrorState, Md, Primary, QUICK_WHEN, STATUS, Sheet, Sk, SkRows, confirmTg, haptic, streamPost, tg, useApp, useLoad, useMainButton, useWhen, Head,
} from "../kit";

const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Có lỗi xảy ra, thử lại nhé.");
const LANGS = ["vi", "en"] as const;
type Lang = (typeof LANGS)[number];
const LANG_NAME: Record<Lang, string> = { vi: "Tiếng Việt", en: "English" };
const CAMP: Record<string, string> = { owner: "Chủ quán", gamer: "Cộng đồng game" };

// ───────── Thành phần dùng chung (pages.tsx cũng dùng) ─────────
/** Ngày giờ VN dạng "YYYY-MM-DDTHH:mm" cho ô datetime-local */
export const toLocalInput = (ts: number | null | undefined) => (ts ? new Date((ts + 7 * 3600) * 1000).toISOString().slice(0, 16) : "");

/** Màn cha cung cấp bộ đếm "đang có sheet mở" để tắt nút Back của Head (tránh Back kích hoạt cả sheet lẫn màn) */
export const GuardCtx = createContext<(d: number) => void>(() => undefined);
export function useSheetGuard() {
  const g = useContext(GuardCtx);
  useEffect(() => { g(1); return () => g(-1); }, [g]);
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="px-f">
      <span className="px-fl">{label}</span>
      {children}
      {hint && <small className="hint">{hint}</small>}
    </div>
  );
}

export type Opt = { value: string; label: string; hint?: string };
/** Chọn một giá trị từ danh sách (bottom sheet, > 5 lựa chọn có ô tìm) */
export function PickSheet({ title, options, value, onPick, close }: { title: string; options: Opt[]; value: string; onPick: (v: string) => void; close: () => void }) {
  useSheetGuard();
  const [q, setQ] = useState("");
  const list = options.filter((o) => !q.trim() || `${o.label} ${o.hint ?? ""}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <Sheet close={close}>
      <h3>{title}</h3>
      {options.length > 5 && <div className="search"><Search size={16} className="hint" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm…" aria-label="Tìm trong danh sách" /></div>}
      <div className="list">
        {list.map((o) => (
          <button key={o.value} className="row" onClick={() => { haptic("tap"); onPick(o.value); close(); }}>
            <span className={`radio ${o.value === value ? "on" : ""}`} />
            <span className="grow"><b>{o.label}</b>{o.hint && <small className="hint">{o.hint}</small>}</span>
          </button>
        ))}
        {!list.length && <p className="hint small pad">Không có kết quả.</p>}
      </div>
    </Sheet>
  );
}

/** Dòng "nhãn — giá trị ›" bấm để mở bottom sheet chọn */
export function PickRow({ label, value, onClick, icon }: { label: string; value: string; onClick: () => void; icon?: ReactNode }) {
  return (
    <button className="px-pick" onClick={() => { haptic("tap"); onClick(); }}>
      {icon}
      <span className="grow"><small className="hint">{label}</small><b>{value}</b></span>
      <ChevronRight size={16} className="hint" />
    </button>
  );
}

export type MediaItem = { id: string; key: string; filename: string; mime: string; size: number; alt: string | null; url: string | null };
/** Chọn ảnh từ thư viện hoặc tải ảnh mới lên */
export function MediaSheet({ onPick, close }: { onPick: (m: { id: string; key: string; url: string | null; alt?: string | null }) => void; close: () => void }) {
  const { adm, say } = useApp();
  useSheetGuard();
  const [q, setQ] = useState("");
  const [dq, setDq] = useState("");
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => { const h = setTimeout(() => setDq(q.trim()), 300); return () => clearTimeout(h); }, [q]);
  const fn = useCallback(async () => (await adm<{ items: MediaItem[] }>("uploadMedia", { query: { q: dq } })).data.items, [adm, dq]);
  const list = useLoad(fn);
  const upload = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set("file", f);
      const r = await adm<MediaItem>("uploadMedia", { form: fd, ms: 120000 });
      haptic("ok");
      onPick({ id: r.data.id, key: r.data.key, url: r.data.url, alt: r.data.alt });
      close();
    } catch (e) { setBusy(false); say(errMsg(e), "error"); }
  };
  const imgs = (list.data ?? []).filter((m) => m.mime.startsWith("image/"));
  return (
    <Sheet close={close}>
      <h3>Chọn ảnh</h3>
      <div className="inrow nowrap">
        <div className="search grow"><Search size={16} className="hint" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm ảnh…" aria-label="Tìm ảnh" /></div>
        <button className="btn sm" disabled={busy} onClick={() => file.current?.click()}>{busy ? <span className="spin sm" /> : <Upload size={16} />}Tải lên</button>
        <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ""; }} />
      </div>
      {busy && <small className="hint">Đang tải ảnh lên, chờ vài giây…</small>}
      {list.loading && !list.data ? <div className="px-grid">{Array.from({ length: 9 }, (_, i) => <Sk key={i} h={100} r={10} />)}</div>
        : list.error && !list.data ? <ErrorState text={list.error} retry={list.reload} />
        : !imgs.length ? <Empty icon={ImageIcon} text={dq ? "Không có ảnh nào khớp." : "Chưa có ảnh nào. Bấm Tải lên để thêm."} />
        : <div className="px-grid">{imgs.map((m) => (
          <button key={m.id} className="px-th" aria-label={m.alt || m.filename} onClick={() => { haptic("tap"); onPick({ id: m.id, key: m.key, url: m.url, alt: m.alt }); close(); }}>
            {m.url && <img src={m.url} alt="" loading="lazy" />}
          </button>
        ))}</div>}
    </Sheet>
  );
}

/** Nhập thời điểm: ô chọn ngày giờ + câu tự nhiên ("mai 8h30") */
export function WhenField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { api } = useApp();
  const [phrase, setPhrase] = useState("");
  const w = useWhen(phrase, api);
  useEffect(() => { if (w.at) onChange(toLocalInput(w.at)); }, [w.at]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="when">
      <label className="small hint"><Clock size={14} /> Thời điểm (giờ VN)</label>
      <input type="datetime-local" value={value} onChange={(e) => { setPhrase(""); onChange(e.target.value); }} aria-label="Ngày giờ đăng" />
      <div className="chips tight">{QUICK_WHEN.map((q) => <button key={q} className={phrase === q ? "on" : ""} onClick={() => { haptic("tap"); setPhrase(q); }}>{q}</button>)}</div>
      <input value={phrase} onChange={(e) => setPhrase(e.target.value)} placeholder="Hoặc gõ: mai 8h30, 15/12 9:00" aria-label="Thời điểm theo câu" />
      {phrase.trim() && <small className={w.at ? "ok" : "hint"}>{w.checking ? "Đang hiểu…" : w.at ? `→ ${fmtDateTime(w.at)}` : "Chưa hiểu thời điểm này"}</small>}
    </div>
  );
}

// ───────── Kiểu dữ liệu ─────────
type PostRow = { id: string; campaign: string | null; status: string; published_at: number | null; updated_at: number; title: string | null; langs: string | null; author: string | null; author_id: string | null };
type PostsData = { posts: PostRow[]; type: string; q: string; status: string; counts: Record<string, number>; camp: string; canDelete: boolean; canWrite: boolean; now: number };

const TABS: [string, string][] = [["", "Tất cả"], ["draft", "Bản nháp"], ["review", "Chờ duyệt"], ["scheduled", "Hẹn giờ"], ["published", "Đã đăng"], ["archived", "Lưu trữ"]];
const CAMPS: [string, string][] = [["", "Tất cả nhóm bài"], ["owner", "Chủ quán"], ["gamer", "Cộng đồng game"], ["none", "Chưa gắn"]];
const MAX_BULK = 80;

// ───────── Tab "Bài viết" ─────────
export function Posts() {
  const [edit, setEdit] = useState<{ id: string; n: number } | null>(null);
  const n = useRef(0);
  return (
    <>
      <PxStyle />
      <div hidden={!!edit}><PostList active={!edit} open={(id) => setEdit({ id, n: ++n.current })} /></div>
      {edit && <PostEditor key={edit.n} id={edit.id} onId={(id) => setEdit((s) => (s ? { ...s, id } : s))} close={() => setEdit(null)} />}
    </>
  );
}

function PostList({ active, open }: { active: boolean; open: (id: string) => void }) {
  const { adm, say, boot, refresh } = useApp();
  const [status, setStatus] = useState("");
  const [camp, setCamp] = useState("");
  const [qIn, setQIn] = useState("");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<string[] | null>(null);
  const [sheet, setSheet] = useState<"camp" | "bulk" | null>(null);
  const [aiOpen, setAiOpen] = useState(false);
  const [idea, setIdea] = useState("");
  const [writing, setWriting] = useState(false);
  const [live, setLive] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  useEffect(() => { const h = setTimeout(() => setQ(qIn.trim()), 350); return () => clearTimeout(h); }, [qIn]);
  const fn = useCallback(async () => (await adm<PostsData>("posts", { query: { status, q, camp } })).data, [adm, status, q, camp]);
  const list = useLoad(fn);
  const wasActive = useRef(true);
  useEffect(() => { if (active && !wasActive.current) list.reload(); wasActive.current = active; }, [active]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (cardRef.current) cardRef.current.scrollTop = cardRef.current.scrollHeight; }, [live]);
  useEffect(() => () => abort.current?.abort(), []);

  const d = list.data;
  const posts = useMemo(() => d?.posts ?? [], [d]);
  const chosen = useMemo(() => (sel ?? []).filter((id) => posts.some((p) => p.id === id)), [sel, posts]);
  const selectable = !!d && (d.canWrite || d.canDelete);
  const toggle = (id: string) => setSel((c) => { const a = c ?? []; return a.includes(id) ? a.filter((x) => x !== id) : [...a, id]; });

  const canWrite = idea.trim().length >= 5;
  const writeRef = useRef<() => void>(() => undefined);
  const write = async () => {
    if (writing || !canWrite) return;
    const ac = new AbortController();
    abort.current = ac;
    setWriting(true); setLive("");
    try {
      const r = await streamPost(idea.trim(), ac.signal, setLive);
      say(`Đã viết xong: ${r.title}`);
      setIdea(""); setAiOpen(false);
      refresh();
      open(r.id);
    } catch (e) {
      if (e instanceof ApiError) say(e.message, "error", () => writeRef.current());
      else say("Đã dừng viết bài.", "info");
    } finally { setWriting(false); setLive(null); abort.current = null; }
  };
  useEffect(() => { writeRef.current = () => void write(); });
  const native = useMainButton({ text: writing ? "AI đang viết…" : "AI viết bài", enabled: canWrite && !writing, loading: writing, onClick: () => void write(), visible: active && boot.ai && aiOpen && !sheet && (canWrite || writing) });

  const bulk = async (to: string) => {
    if (!chosen.length || busy) return;
    if (to === "delete" && !(await confirmTg(`Xoá vĩnh viễn ${chosen.length} bài đã chọn? Không thể khôi phục.`))) return;
    if (to === "archived" && !(await confirmTg(`Lưu trữ ${chosen.length} bài? Bài sẽ ẩn khỏi website.`))) return;
    setBusy(true);
    try {
      const r = await adm<{ message?: string }>("posts", { form: { intent: "bulk", to, type: "post", ids: chosen.slice(0, MAX_BULK) } });
      haptic("ok"); say(r.data?.message ?? "Đã áp dụng");
      setSheet(null); setSel(null); list.reload(); refresh();
    } catch (e) { say(errMsg(e), "error", () => void bulk(to)); } finally { setBusy(false); }
  };

  const filtered = !!(status || camp || q);
  const allOn = chosen.length === Math.min(posts.length, MAX_BULK);
  return (
    <>
      <div className="inrow between">
        <h1 className="title">Bài viết</h1>
        {selectable && posts.length > 0 && (
          <button className="ghost fit" onClick={() => { haptic("tap"); setSel(sel ? null : []); }}>{sel ? <X size={16} /> : <CheckSquare size={16} />}{sel ? "Xong" : "Chọn"}</button>
        )}
      </div>

      <div className="actions" style={{ marginBottom: 12 }}>
        {boot.ai && <button className="ghost" onClick={() => { haptic("tap"); setAiOpen((v) => !v); }}><Sparkles size={16} /> Viết bằng AI</button>}
        {(!d || d.canWrite) && <button className="ghost" onClick={() => { haptic("tap"); open("new"); }}><FilePlus size={16} /> Tạo bài trống</button>}
      </div>

      {boot.ai && aiOpen && (
        <div className="card">
          <textarea rows={3} placeholder="Ví dụ: 5 sai lầm khi mở quán cà phê nhỏ" value={idea} disabled={writing} onChange={(e) => setIdea(e.target.value)} maxLength={3000} aria-label="Ý tưởng bài viết" />
          <Primary native={native} text={writing ? "AI đang viết…" : "AI viết bài"} icon={<Sparkles size={16} />} disabled={!canWrite} loading={writing} onClick={() => void write()} />
        </div>
      )}
      {live !== null && (
        <div className="card live">
          <div className="inrow between">
            <small className="hint"><Sparkles size={13} /> AI đang viết…</small>
            <button className="ghost fit stop" aria-label="Dừng viết" onClick={() => { haptic("tap"); abort.current?.abort(); }}><Square size={13} /> Dừng</button>
          </div>
          <div className="stream" ref={cardRef}>{live ? <Md text={live} /> : <><Sk h={14} w="60%" /><Sk h={12} /><Sk h={12} w="85%" /></>}<span className="caret" /></div>
        </div>
      )}

      <div className="chips">
        {TABS.map(([k, l]) => (
          <button key={k} className={status === k ? "on" : ""} onClick={() => { haptic("tap"); setStatus(k); }}>{l}{d ? ` ${d.counts[k] ?? 0}` : ""}</button>
        ))}
      </div>
      <div className="inrow nowrap" style={{ marginBottom: 12 }}>
        <div className="search grow"><Search size={16} className="hint" /><input type="search" enterKeyHint="search" value={qIn} onChange={(e) => setQIn(e.target.value)} placeholder="Tìm theo tiêu đề…" aria-label="Tìm bài viết" /></div>
        <button className={`px-filter ${camp ? "on" : ""}`} onClick={() => { haptic("tap"); setSheet("camp"); }} aria-label="Lọc theo nhóm bài"><Layers size={16} />{camp ? CAMPS.find(([k]) => k === camp)?.[1] : "Nhóm bài"}</button>
      </div>

      {list.loading && !d ? <SkRows n={6} /> : list.error && !d ? <ErrorState text={list.error} retry={list.reload} /> : !posts.length ? (
        <Empty icon={FileText} text={filtered ? "Không tìm thấy bài nào." : "Chưa có bài nào. Hãy tạo bài đầu tiên."}
          action={filtered ? "Xoá bộ lọc" : undefined} onAction={() => { setStatus(""); setCamp(""); setQIn(""); }} />
      ) : (
        <div className={`list ${list.loading ? "dim" : ""}`}>
          {posts.map((p) => {
            const on = chosen.includes(p.id);
            return (
              <button key={p.id} className="row post px-post" onClick={() => { haptic("tap"); if (sel) toggle(p.id); else open(p.id); }}>
                {sel && <span className={`px-chk ${on ? "on" : ""}`}>{on && <Check size={14} />}</span>}
                <div className="grow">
                  <b className="clamp">{p.title || "(chưa có tiêu đề)"}</b>
                  <small><i style={{ background: STATUS[p.status]?.[1] }} />{STATUS[p.status]?.[0] ?? p.status}
                    {p.published_at && (p.status === "scheduled" || p.status === "published") ? ` · ${fmtDateTime(p.published_at)}` : ` · sửa ${fmtDateTime(p.updated_at)}`}
                    {p.campaign && CAMP[p.campaign] ? ` · ${CAMP[p.campaign]}` : ""}{p.langs?.includes("en") ? " · Có tiếng Anh" : ""}</small>
                </div>
                {!sel && <ChevronRight size={16} className="hint" />}
              </button>
            );
          })}
        </div>
      )}
      {sel && <div style={{ height: 70 }} />}
      {sel && (
        <div className="px-bar">
          <span className="grow"><b>Đã chọn {chosen.length}</b></span>
          <button className="ghost fit" onClick={() => setSel(allOn ? [] : posts.slice(0, MAX_BULK).map((p) => p.id))}>{allOn ? "Bỏ hết" : posts.length > MAX_BULK ? `Chọn ${MAX_BULK} đầu` : "Chọn hết"}</button>
          <button className="btn sm" disabled={!chosen.length || busy} onClick={() => { haptic("tap"); setSheet("bulk"); }}>Thao tác</button>
        </div>
      )}

      {sheet === "camp" && <PickSheet title="Lọc theo chiến dịch" value={camp} options={CAMPS.map(([value, label]) => ({ value, label }))} onPick={setCamp} close={() => setSheet(null)} />}
      {sheet === "bulk" && (
        <Sheet close={() => setSheet(null)}>
          <h3>{chosen.length} bài đã chọn</h3>
          <div className="list">
            {d?.canWrite && status === "archived" && <BulkRow icon={<Undo2 size={18} />} text="Khôi phục về bản nháp" onClick={() => void bulk("restore")} />}
            {d?.canWrite && status !== "draft" && status !== "archived" && <BulkRow icon={<FileText size={18} />} text="Chuyển về bản nháp" onClick={() => void bulk("draft")} />}
            {d?.canWrite && status !== "review" && status !== "archived" && <BulkRow icon={<Eye size={18} />} text="Chuyển sang chờ duyệt" onClick={() => void bulk("review")} />}
            {d?.canWrite && status !== "archived" && <BulkRow icon={<Archive size={18} />} text="Lưu trữ" onClick={() => void bulk("archived")} />}
            {d?.canDelete && <BulkRow danger icon={<Trash2 size={18} />} text="Xoá vĩnh viễn" onClick={() => void bulk("delete")} />}
          </div>
          {busy && <small className="hint">Đang xử lý…</small>}
        </Sheet>
      )}
    </>
  );
}

function BulkRow({ icon, text, onClick, danger }: { icon: ReactNode; text: string; onClick: () => void; danger?: boolean }) {
  return <button className="row" style={danger ? { color: "var(--red)" } : undefined} onClick={onClick}>{icon}<b className="grow">{text}</b></button>;
}

// ───────── Trình sửa bài ─────────
type Tr = { title: string; slug: string; excerpt: string; body: string; seo_title: string; seo_desc: string; author_note: string; author_note_by: "author" | "ai" | "" };
type RawTr = Partial<Record<keyof Tr, string | null>>;
type EditData = {
  post: { id: string; status: string; cover_media: string | null; category_id: string | null; campaign: string | null; published_at: number | null; type: string; author_id: string | null } | null;
  type: string; trs: Record<string, RawTr>; tags: string; cats: { id: string; name: string }[];
  cover: { id: string; url: string | null } | null;
  revisions: { id: number; lang: string; title: string; at: number; user: string | null }[]; canPublish: boolean;
};
type Seo = { keyword: string; intent: string; slug: string; title: string; seo_title: string; seo_desc: string; excerpt: string; tags: string[]; alts: { src: string; alt: string }[]; issues: string[] };
type AiOut = { task: string; text: string; data: unknown };

const emptyTr = (r?: RawTr): Tr => ({
  title: r?.title ?? "", slug: r?.slug ?? "", excerpt: r?.excerpt ?? "", body: r?.body ?? "", seo_title: r?.seo_title ?? "", seo_desc: r?.seo_desc ?? "",
  author_note: r?.author_note ?? "", author_note_by: r?.author_note_by === "ai" ? "ai" : r?.author_note_by === "author" ? "author" : "",
});
const initTrs = (d: EditData) => Object.fromEntries(LANGS.map((l) => [l, emptyTr(d.trs[l])])) as Record<Lang, Tr>;

function PostEditor({ id, onId, close }: { id: string; onId: (id: string) => void; close: () => void }) {
  const { adm } = useApp();
  const fn = useCallback(async () => (await adm<EditData>("post", { params: { id }, query: id === "new" ? { type: "post" } : undefined })).data, [adm, id]);
  const load = useLoad(fn);
  if (!load.data) {
    return (
      <>
        <Head title={id === "new" ? "Bài mới" : "Sửa bài"} back={close} />
        {load.loading ? <><Sk h={44} /><div style={{ height: 10 }} /><Sk h={44} /><div style={{ height: 10 }} /><Sk h={300} r={14} /></> : <ErrorState text={load.error ?? "Không mở được bài viết."} retry={load.reload} />}
      </>
    );
  }
  return <EditForm id={id} data={load.data} reload={load.reload} onId={onId} close={close} />;
}

function EditForm({ id, data, reload, onId, close }: { id: string; data: EditData; reload: () => void; onId: (id: string) => void; close: () => void }) {
  const { adm, say, boot, refresh } = useApp();
  const isNew = !data.post;
  const [tab, setTab] = useState<"content" | "settings" | "ai">("content");
  const [lang, setLang] = useState<Lang>("vi");
  const [trs, setTrs] = useState(() => initTrs(data));
  const [status, setStatus] = useState(data.post?.status ?? "draft");
  const [when, setWhen] = useState(toLocalInput(data.post?.published_at));
  const [cover, setCover] = useState(data.cover);
  const [cat, setCat] = useState(data.post?.category_id ?? "");
  const [camp, setCamp] = useState(data.post?.campaign ?? "");
  const [tags, setTags] = useState(data.tags);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState(false);
  const [sheet, setSheet] = useState<"status" | "cat" | "camp" | "media" | "when" | null>(null);

  // Sau khi lưu và tải lại: đồng bộ lại (slug do máy chủ tạo…)
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    setTrs(initTrs(data)); setStatus(data.post?.status ?? "draft"); setWhen(toLocalInput(data.post?.published_at));
    setCover(data.cover); setCat(data.post?.category_id ?? ""); setCamp(data.post?.campaign ?? ""); setTags(data.tags); setDirty(false);
  }, [data]);

  const cur = trs[lang];
  const touch = () => setDirty(true);
  const set = (patch: Partial<Tr>, l: Lang = lang) => { setTrs((s) => ({ ...s, [l]: { ...s[l], ...patch } })); touch(); };
  const hasTitle = LANGS.some((l) => trs[l].title.trim());

  const statusOpts: Opt[] = [
    { value: "draft", label: "Bản nháp" }, { value: "review", label: "Chờ duyệt" },
    ...(data.canPublish ? [{ value: "scheduled", label: "Hẹn giờ" }, { value: "published", label: "Đăng" }, { value: "archived", label: "Lưu trữ" }] : []),
  ];
  const origin = boot.site.replace(/\/$/, "");
  const liveLang: Lang = data.trs.vi?.slug ? "vi" : "en";
  const liveSlug = data.trs[liveLang]?.slug ?? "";
  const liveUrl = data.post?.status === "published" && liveSlug ? `${origin}${localePath(liveLang, `/blog/${liveSlug}`)}` : null;
  const openUrl = (u: string) => { const t = tg(); if (t?.openLink) t.openLink(u); else window.open(u, "_blank"); };

  const created = useRef(false); // bài mới đã tạo xong, chờ nạp lại → chặn bấm Lưu tạo trùng
  const save = async (over?: { status?: string; when?: string }): Promise<boolean> => {
    if (saving || (isNew && created.current)) return false;
    const st = over?.status ?? status;
    const wh = over?.when ?? when;
    if (!hasTitle) { say("Cần nhập ít nhất một tiêu đề.", "error"); return false; }
    if (st === "scheduled" && !wh) { say("Hẹn giờ cần chọn thời điểm đăng.", "error"); setSheet("when"); return false; }
    const fd = new FormData();
    fd.set("intent", "save"); fd.set("type", "post"); fd.set("status", st);
    if ((st === "scheduled" || st === "published") && wh) fd.set("published_at", wh);
    fd.set("cover_media", cover?.id ?? ""); fd.set("category_id", cat); fd.set("campaign", camp); fd.set("tags", tags);
    for (const l of LANGS) for (const [k, v] of Object.entries(trs[l])) fd.set(`${l}.${k}`, v);
    setSaving(true);
    try {
      const r = await adm<{ message?: string }>("post", { params: { id }, form: fd });
      haptic("ok");
      if (isNew && r.redirect) {
        const nid = r.redirect.split("/").filter(Boolean).pop() ?? "";
        say("Đã tạo bài");
        refresh();
        if (nid) { created.current = true; setDirty(false); onId(nid); return true; }
      }
      say(r.data?.message ?? "Đã lưu");
      setDirty(false); refresh(); reload();
      return true;
    } catch (e) { say(errMsg(e), "error", () => void save(over)); return false; } finally { setSaving(false); }
  };

  const del = async () => {
    if (!(await confirmTg("Xoá vĩnh viễn bài này? Không thể khôi phục."))) return;
    setSaving(true);
    try { await adm("post", { params: { id }, form: { intent: "delete" } }); haptic("ok"); say("Đã xoá bài"); refresh(); close(); }
    catch (e) { say(errMsg(e), "error", () => void del()); } finally { setSaving(false); }
  };
  const tryClose = async () => { if (!dirty || (await confirmTg("Bỏ các thay đổi chưa lưu?"))) close(); };

  const saveText = status === "published" ? "Lưu và đăng" : status === "scheduled" ? "Lưu và hẹn giờ" : isNew ? "Tạo bài" : "Lưu";
  const native = useMainButton({ text: saving ? "Đang lưu…" : saveText, enabled: (dirty || isNew) && hasTitle, loading: saving, onClick: () => void save(), visible: !sheet && tab !== "ai" && (dirty || isNew) });

  const slugHint = cur.slug ? undefined : cur.title ? `Để trống sẽ là: ${slugify(cur.title)}` : "Để trống sẽ tự tạo";
  const html = useMemo(() => (preview ? renderMarkdown(cur.body) : ""), [preview, cur.body]);
  const words = cur.body.split(/\s+/).filter(Boolean).length;
  const savedStatus = data.post?.status ?? "draft";

  return (
    <>
      <Head title={cur.title || trs.vi.title || (isNew ? "Bài mới" : "Sửa bài")} back={sheet ? undefined : () => void tryClose()}
        right={<>
          {liveUrl && <button className="icon" title="Xem bài trên website" aria-label="Xem bài trên website" onClick={() => openUrl(liveUrl)}><Globe size={18} /></button>}
        </>} />
      <div className="badges" style={{ marginBottom: 10 }}>
        <em style={{ color: STATUS[savedStatus]?.[1] }}>{isNew ? "Chưa lưu" : STATUS[savedStatus]?.[0]}</em>{dirty && <em>Có thay đổi chưa lưu</em>}
      </div>
      <div className="seg">
        {([["content", "Nội dung"], ["settings", "Cài đặt"], ...(boot.ai ? [["ai", "AI"]] : [])] as [typeof tab, string][]).map(([k, l]) => (
          <button key={k} className={tab === k ? "on" : ""} onClick={() => { haptic("tap"); setTab(k); }}>{k === "ai" && <Sparkles size={14} />}{l}</button>
        ))}
      </div>

      {tab !== "settings" && (
        <div className="chips tight" style={{ paddingBottom: 12 }}>
          {LANGS.map((l) => <button key={l} className={lang === l ? "on" : ""} onClick={() => { haptic("tap"); setLang(l); }}><Languages size={13} style={{ verticalAlign: -2 }} /> {LANG_NAME[l]}{trs[l].title ? "" : " (trống)"}</button>)}
        </div>
      )}

      {tab === "content" && (
        <>
          <div className="card">
            <Field label="Tiêu đề"><input value={cur.title} maxLength={200} onChange={(e) => set({ title: e.target.value })} placeholder="Tiêu đề bài viết" style={{ fontWeight: 600, fontSize: 17 }} /></Field>
            <Field label="Tóm tắt (không bắt buộc)" hint={`${cur.excerpt.length}/500`}><textarea rows={3} maxLength={500} value={cur.excerpt} onChange={(e) => set({ excerpt: e.target.value })} /></Field>
          </div>
          <div className="card">
            <div className="inrow between">
              <span className="px-fl">Nội dung · {words} từ</span>
              <div className="seg" style={{ margin: 0 }}>
                <button className={!preview ? "on" : ""} onClick={() => setPreview(false)}>Soạn</button>
                <button className={preview ? "on" : ""} onClick={() => setPreview(true)}>Xem trước</button>
              </div>
            </div>
            {preview
              ? (cur.body.trim() ? <div className="px-prose" dangerouslySetInnerHTML={{ __html: html }} /> : <p className="hint small">Chưa có nội dung để xem.</p>)
              : <textarea className="px-body" value={cur.body} maxLength={200000} onChange={(e) => set({ body: e.target.value })} placeholder="Viết nội dung bài ở đây…" aria-label="Nội dung bài viết" />}
          </div>
          <div className="card">
            <div className="inrow between">
              <span className="px-fl">Lời bình của tác giả</span>
              {cur.author_note && <em className="px-tagbadge">{cur.author_note_by === "ai" ? "AI soạn" : "Tác giả viết"}</em>}
            </div>
            <textarea rows={4} maxLength={2000} value={cur.author_note} placeholder="Góc nhìn của bạn. Để trống thì AI viết giúp."
              onChange={(e) => set({ author_note: e.target.value, author_note_by: "author" })} aria-label="Lời bình của tác giả" />
          </div>
          <details className="card">
            <summary style={{ minHeight: 44, display: "flex", alignItems: "center", fontWeight: 600 }}>Nâng cao: hiển thị trên Google</summary>
            <Field label="Đường dẫn bài" hint={slugHint}><input value={cur.slug} maxLength={100} autoCapitalize="none" autoCorrect="off" onChange={(e) => set({ slug: e.target.value })} placeholder="Ví dụ: cach-mo-quan-cafe" /></Field>
            <Field label="Tiêu đề trên Google (không bắt buộc)" hint={`${cur.seo_title.length}/120`}><input value={cur.seo_title} maxLength={120} onChange={(e) => set({ seo_title: e.target.value })} /></Field>
            <Field label="Mô tả trên Google (không bắt buộc)" hint={`${cur.seo_desc.length}/300`}><textarea rows={3} maxLength={300} value={cur.seo_desc} onChange={(e) => set({ seo_desc: e.target.value })} /></Field>
          </details>
        </>
      )}

      {tab === "settings" && (
        <>
          <div className="card">
            <PickRow label="Trạng thái" value={STATUS[status]?.[0] ?? status} onClick={() => setSheet("status")} icon={<i className="tag" style={{ background: STATUS[status]?.[1] }} />} />
            {data.canPublish && (status === "scheduled" || status === "published") && (
              <PickRow label={status === "scheduled" ? "Hẹn đăng lúc" : "Thời điểm đăng"} value={when ? fmtDateTime(Date.parse(`${when}:00+07:00`) / 1000) : status === "published" ? "Ngay khi lưu" : "Chưa chọn"} onClick={() => setSheet("when")} icon={<Clock size={16} />} />
            )}
            <PickRow label="Chuyên mục" value={data.cats.find((c) => c.id === cat)?.name ?? "Không có"} onClick={() => setSheet("cat")} />
            <PickRow label="Nhóm bài" value={CAMP[camp] ?? "Chưa gắn"} onClick={() => setSheet("camp")} />
            <Field label="Từ khoá gắn bài (cách nhau bằng dấu phẩy)"><input value={tags} onChange={(e) => { setTags(e.target.value); touch(); }} autoCapitalize="none" placeholder="Ví dụ: cà phê, mở quán" /></Field>
          </div>
          <div className="card">
            <span className="px-fl">Ảnh bìa</span>
            {cover?.url ? <img className="px-cover" src={cover.url} alt="" /> : <div className="px-cover ph"><ImageIcon size={26} /></div>}
            <div className="actions">
              <button className="ghost" onClick={() => setSheet("media")}><ImageIcon size={16} /> {cover ? "Đổi ảnh" : "Chọn ảnh"}</button>
              {cover && <button className="ghost danger" onClick={() => { setCover(null); touch(); }}><X size={16} /> Bỏ ảnh</button>}
            </div>
          </div>
          {!isNew && data.canPublish && data.post && (
            <div className="card">
              <span className="px-fl">Thao tác nhanh (lưu ngay)</span>
              <div className="actions">
                {savedStatus !== "published" && <button className="ghost" disabled={saving} onClick={async () => { if (await confirmTg("Lưu và đăng bài này ngay?")) { setStatus("published"); void save({ status: "published", when: "" }); } }}><Rocket size={16} /> Đăng ngay</button>}
                {savedStatus !== "published" && <button className="ghost" disabled={saving} onClick={() => { setStatus("scheduled"); touch(); setSheet("when"); }}><Clock size={16} /> Hẹn giờ</button>}
                {savedStatus !== "draft" && <button className="ghost" disabled={saving} onClick={() => { setStatus("draft"); void save({ status: "draft" }); }}><Undo2 size={16} /> Về bản nháp</button>}
                {savedStatus !== "archived" && <button className="ghost" disabled={saving} onClick={async () => { if (await confirmTg("Lưu trữ bài này? Bài sẽ ẩn khỏi website.")) { setStatus("archived"); void save({ status: "archived" }); } }}><Archive size={16} /> Lưu trữ</button>}
              </div>
            </div>
          )}
          {data.revisions.length > 0 && (
            <div className="card">
              <span className="px-fl">Lịch sử sửa ({data.revisions.length})</span>
              {data.revisions.map((r) => <small key={r.id} className="hint"><b style={{ textTransform: "uppercase" }}>{r.lang}</b> · {fmtDateTime(r.at)} · {r.user ?? "?"}</small>)}
            </div>
          )}
          {!isNew && <button className="ghost danger" style={{ width: "100%", marginBottom: 12 }} disabled={saving} onClick={() => void del()}><Trash2 size={16} /> Xoá bài</button>}
        </>
      )}

      {tab === "ai" && <AiTab lang={lang} cur={cur} postId={isNew ? "" : id} tags={tags} setTags={(t) => { setTags(t); touch(); }} set={set} setLang={setLang} goContent={() => setTab("content")} />}

      <Primary native={native} text={saving ? "Đang lưu…" : saveText} loading={saving} disabled={(!dirty && !isNew) || !hasTitle} onClick={() => void save()} />

      {sheet === "status" && <PickSheet title="Trạng thái bài" value={status} options={statusOpts} onPick={(v) => { setStatus(v); touch(); if (v === "scheduled" && !when) setTimeout(() => setSheet("when"), 0); }} close={() => setSheet(null)} />}
      {sheet === "cat" && <PickSheet title="Chuyên mục" value={cat} options={[{ value: "", label: "Không có" }, ...data.cats.map((c) => ({ value: c.id, label: c.name }))]} onPick={(v) => { setCat(v); touch(); }} close={() => setSheet(null)} />}
      {sheet === "camp" && <PickSheet title="Nhóm bài" value={camp} options={[{ value: "", label: "Chưa gắn" }, { value: "owner", label: "Chủ quán" }, { value: "gamer", label: "Cộng đồng game" }]} onPick={(v) => { setCamp(v); touch(); }} close={() => setSheet(null)} />}
      {sheet === "media" && <MediaSheet onPick={(m) => { setCover({ id: m.id, url: m.url }); touch(); }} close={() => setSheet(null)} />}
      {sheet === "when" && (
        <Sheet close={() => setSheet(null)}>
          <h3>{status === "scheduled" ? "Hẹn giờ đăng" : "Thời điểm đăng"}</h3>
          <WhenField value={when} onChange={(v) => { setWhen(v); touch(); }} />
          <button className="btn" onClick={() => { if (status === "scheduled" && !when) return; setSheet(null); }}><Check size={16} /> Xong</button>
        </Sheet>
      )}
    </>
  );
}

// ───────── Trợ lý AI trong trình sửa bài ─────────
function AiTab({ lang, cur, postId, tags, setTags, set, setLang, goContent }: {
  lang: Lang; cur: Tr; postId: string; tags: string; setTags: (t: string) => void; set: (p: Partial<Tr>, l?: Lang) => void; setLang: (l: Lang) => void; goContent: () => void;
}) {
  const { adm, say } = useApp();
  const [topic, setTopic] = useState("");
  const [out, setOut] = useState<AiOut | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const other: Lang = lang === "vi" ? "en" : "vi";
  const run = async (task: string, input: Record<string, string>) => {
    setBusy(task);
    try {
      const r = await adm<{ text: string; data: unknown }>("ai", { params: { task }, json: { lang, ...input }, ms: 90000 });
      haptic("ok");
      setOut({ task, text: r.data.text ?? "", data: r.data.data });
    } catch (e) { say(errMsg(e), "error", () => void run(task, input)); } finally { setBusy(null); }
  };
  const tools: { task: string; label: string; need?: "body" | "topic"; input: () => Record<string, string> }[] = [
    { task: "draft", label: "Viết bài từ chủ đề", need: "topic", input: () => ({ topic }) },
    { task: "outline", label: "Lập dàn ý", input: () => ({ topic: topic || cur.title }) },
    { task: "rewrite", label: "Viết lại cho mượt", need: "body", input: () => ({ text: cur.body }) },
    { task: "excerpt", label: "Viết tóm tắt", need: "body", input: () => ({ text: cur.body }) },
    { task: "seo_full", label: "Tối ưu cho Google (đầy đủ)", need: "body", input: () => ({
      postId, title: cur.title, text: cur.body,
      current: [cur.slug && `slug: ${cur.slug}`, cur.seo_title && `seo_title: ${cur.seo_title}`, cur.seo_desc && `seo_desc: ${cur.seo_desc}`, cur.excerpt && `excerpt: ${cur.excerpt}`, tags && `tags: ${tags}`].filter(Boolean).join("\n"),
    }) },
    { task: "seo", label: "Tiêu đề và mô tả trên Google", need: "body", input: () => ({ text: `${cur.title}\n\n${cur.body}` }) },
    { task: "translate", label: `Dịch sang ${other.toUpperCase()}`, need: "body", input: () => ({ to: other, title: cur.title, text: cur.body }) },
    { task: "author_note", label: "Viết lời bình", need: "body", input: () => ({ title: cur.title, text: cur.body, existing: cur.author_note }) },
  ];
  const full = out?.task === "seo_full" ? (out.data as Seo | null) : null;
  const seo = out?.task === "seo" ? (out.data as { title?: string; description?: string } | null) : null;
  const applied = (m: string) => { haptic("ok"); say(m); };

  const applyFull = (s: Seo) => {
    let body = cur.body;
    for (const x of s.alts) body = body.replace(new RegExp(`!\\[[^\\]]*\\]\\(${x.src.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "g"), `![${x.alt}](${x.src}`);
    set({ slug: s.slug, seo_title: s.seo_title, seo_desc: s.seo_desc, excerpt: s.excerpt || cur.excerpt, body, ...(cur.title ? {} : { title: s.title }) });
    if (s.tags.length) setTags(s.tags.join(", "));
    applied("Đã áp dụng gợi ý. Kiểm tra rồi lưu.");
  };
  const applyTranslate = () => {
    if (!out) return;
    const [first, ...rest] = out.text.split("\n");
    set({ title: first.replace(/^#+\s*|^TIÊU ĐỀ:\s*|^TITLE:\s*/i, "").trim(), body: rest.join("\n").trim(), slug: "" }, other);
    setLang(other); goContent(); applied(`Đã đưa vào bản ${other.toUpperCase()}. Kiểm tra rồi lưu.`);
  };

  return (
    <>
      <div className="card">
        <textarea rows={3} placeholder="Ví dụ: 5 sai lầm khi mở quán cà phê" value={topic} onChange={(e) => setTopic(e.target.value)} aria-label="Chủ đề cho AI" />
        <div className="px-tools">
          {tools.map((t) => (
            <button key={t.task} className="ghost" disabled={!!busy || (t.need === "body" && !cur.body.trim()) || (t.need === "topic" && !topic.trim())} onClick={() => void run(t.task, t.input())}>
              {busy === t.task ? <span className="spin sm" style={{ borderTopColor: "var(--acc)", borderColor: "var(--sep)" }} /> : <Sparkles size={14} />}{t.label}
            </button>
          ))}
        </div>
        <small className="hint">Kết quả dùng cho bản {LANG_NAME[lang]}.</small>
      </div>
      {busy && <div className="card"><small className="hint"><Sparkles size={13} /> AI đang viết…</small><Sk h={12} /><Sk h={12} w="80%" /><Sk h={12} w="60%" /></div>}
      {out && !busy && (
        <div className="card">
          {full ? (
            <div className="px-seo">
              {([["Từ khoá chính", `${full.keyword} (${full.intent})`], ["Đường dẫn", full.slug], ["Tiêu đề", full.title], ["Tiêu đề trên Google", full.seo_title], ["Mô tả trên Google", full.seo_desc], ["Tóm tắt", full.excerpt], ["Từ khoá gắn bài", full.tags.join(", ")]] as [string, string][]).map(([k, v]) => (
                <div key={k}><small className="hint">{k}</small><div>{v || "—"}</div></div>
              ))}
              {full.alts.length > 0 && <div><small className="hint">Mô tả ảnh ({full.alts.length})</small>{full.alts.map((a) => <div key={a.src}>• {a.alt}</div>)}</div>}
              {full.issues.length > 0 && <div><small className="hint">Góp ý</small>{full.issues.map((i, n) => <div key={n}>• {i}</div>)}</div>}
            </div>
          ) : <div className="px-out"><Md text={out.text} /></div>}
          <div className="actions">
            {(out.task === "draft" || out.task === "rewrite") && <button className="ghost" onClick={() => { set({ body: out.text }); applied("Đã thay nội dung"); goContent(); }}>Thay nội dung</button>}
            {(out.task === "draft" || out.task === "outline") && <button className="ghost" onClick={() => { set({ body: `${cur.body}\n\n${out.text}`.trim() }); applied("Đã chèn cuối bài"); goContent(); }}>Chèn cuối bài</button>}
            {out.task === "excerpt" && <button className="ghost" onClick={() => { set({ excerpt: out.text }); applied("Đã dùng làm đoạn trích"); }}>Dùng làm đoạn trích</button>}
            {out.task === "author_note" && <button className="ghost" onClick={() => { set({ author_note: out.text.trim(), author_note_by: "ai" }); applied("Đã điền lời bình"); }}>Dùng làm lời bình</button>}
            {full && <button className="ghost" onClick={() => applyFull(full)}>Áp dụng tất cả</button>}
            {seo && <button className="ghost" onClick={() => { set({ seo_title: seo.title ?? cur.seo_title, seo_desc: seo.description ?? cur.seo_desc }); applied("Đã điền cho Google"); }}>Dùng cho Google</button>}
            {out.task === "translate" && <button className="ghost" onClick={applyTranslate}>Đưa vào bản {other.toUpperCase()}</button>}
            <button className="ghost" onClick={() => { void navigator.clipboard?.writeText(out.text).then(() => say("Đã sao chép"), () => say("Không sao chép được", "error")); }}>Sao chép</button>
          </div>
        </div>
      )}
    </>
  );
}

export const PX_CSS = `
.px-f{display:flex;flex-direction:column;gap:5px}.px-fl{font-size:13px;font-weight:600;color:var(--hint)}
.px-pick{display:flex;align-items:center;gap:10px;min-height:48px;padding:6px 2px;width:100%;border-bottom:1px solid var(--sep)}.px-pick .grow b{font-weight:600}
.px-pick .grow small{font-size:12px}
.px-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.px-th{aspect-ratio:1;border-radius:10px;overflow:hidden;background:var(--bg2);padding:0}.px-th img{width:100%;height:100%;object-fit:cover;display:block}
.px-filter{flex:none;display:flex;gap:6px;align-items:center;min-height:44px;padding:0 12px;border-radius:12px;background:var(--sec);border:1px solid var(--sep);font-size:14px;max-width:46%}
.px-filter.on{background:var(--acc);color:var(--acctx);border-color:transparent}
.px-post{min-height:56px}
.px-chk{width:24px;height:24px;border-radius:7px;border:2px solid var(--hint);flex:none;display:grid;place-items:center}.px-chk.on{background:var(--acc);border-color:var(--acc);color:var(--acctx)}
.px-bar{position:fixed;left:10px;right:10px;bottom:calc(64px + var(--tg-safe-area-inset-bottom,0px) + env(safe-area-inset-bottom,0px));z-index:12;display:flex;align-items:center;gap:8px;background:var(--bg);border:1px solid var(--sep);border-radius:16px;padding:8px 10px;box-shadow:0 4px 18px rgba(0,0,0,.18)}
.px-body{min-height:55vh;min-height:55dvh;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:15px;line-height:1.5;resize:vertical}
.px-cover{width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:12px;background:var(--bg2)}.px-cover.ph{display:grid;place-items:center;color:var(--hint)}
.px-prose{font-size:15px;line-height:1.6;overflow-wrap:anywhere}.px-prose img{max-width:100%;height:auto;border-radius:10px}.px-prose h1,.px-prose h2,.px-prose h3{margin:14px 0 6px;line-height:1.25}.px-prose pre{overflow-x:auto;background:var(--bg2);padding:10px;border-radius:10px}.px-prose code{background:var(--bg2);padding:1px 4px;border-radius:5px}.px-prose blockquote{margin:8px 0;padding-left:12px;border-left:3px solid var(--sep);color:var(--hint)}.px-prose a{color:var(--link)}.px-prose table{display:block;overflow-x:auto}
.px-tagbadge{font-style:normal;font-size:11px;padding:2px 8px;border-radius:999px;background:var(--bg2);color:var(--hint)}
.px-tools{display:flex;flex-wrap:wrap;gap:8px}.px-tools .ghost{flex:1 1 45%;min-height:44px;font-size:14px}
.px-seo{display:flex;flex-direction:column;gap:8px;font-size:14px;overflow-wrap:anywhere}.px-out{max-height:320px;overflow-y:auto}
.px-bl{border:1px solid var(--sep);border-radius:14px;padding:10px;display:flex;flex-direction:column;gap:8px;background:var(--bg)}
.px-bl-h{display:flex;align-items:center;gap:6px}.px-ib{width:44px;height:44px;border-radius:10px;display:grid;place-items:center;flex:none;background:var(--bg2)}.px-ib:disabled{opacity:.35}
.px-lang{display:flex;gap:8px;align-items:flex-start}.px-lang>em{font-style:normal;font-size:11px;font-weight:700;text-transform:uppercase;color:var(--hint);padding-top:13px;width:22px;flex:none}
`;

export function PxStyle() { return <style>{PX_CSS}</style>; }
