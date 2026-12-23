// /admin/tg/posts — Bài viết
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { Archive, Check, CheckSquare, Clock, Eye, FilePlus, FileText, Rocket, Sparkles, Square, Trash2, Undo2, X } from "lucide-react";
import { fmtDateTime } from "~/lib/time";
import {
  ApiError, confirmTg, haptic, QUICK_WHEN, streamPost, to, useAdmAction, useAdmQuery, useApiAction, useRefresh, useTg, useWhen,
} from "~/components/tg/core";
import {
  Btn, Card, Field, List, Md, QueryView, Row, Screen, SearchBox, Seg, Sheet, Sk, SkRows, StatusBadge, Spinner, MainAction, useSearch,
} from "~/components/tg/ui";

type PostRow = { id: string; campaign: string | null; status: string; published_at: number | null; updated_at: number; title: string | null; langs: string | null; author: string | null; author_id: string | null };
type PostsData = { posts: PostRow[]; type: string; q: string; status: string; counts: Record<string, number>; camp: string; canDelete: boolean; canWrite: boolean; now: number };

const TABS: [string, string][] = [["", "Tất cả"], ["draft", "Bản nháp"], ["review", "Chờ duyệt"], ["scheduled", "Hẹn giờ"], ["published", "Đã đăng"], ["archived", "Lưu trữ"]];
const CAMPS: [string, string][] = [["", "Mọi nhóm bài"], ["owner", "Chủ quán"], ["gamer", "Cộng đồng game"], ["none", "Chưa gắn"]];
const CAMP: Record<string, string> = { owner: "Chủ quán", gamer: "Cộng đồng game" };
const MAX_BULK = 80;
const REFRESH = ["posts", "post", "dashboard", "api:boot"];

export default function PostsScreen() {
  const { boot, owner, say, api } = useTg();
  const nav = useNavigate();
  const refresh = useRefresh();
  const [sp, setSp] = useSearchParams();
  const status = sp.get("status") ?? "";
  const camp = sp.get("camp") ?? "";
  const urlQ = sp.get("q") ?? "";

  const setParam = (k: string, v: string) => setSp((p) => { const n = new URLSearchParams(p); if (v) n.set(k, v); else n.delete(k); return n; }, { replace: true });
  const [qIn, q, setQIn] = useSearch(urlQ);
  useEffect(() => { if (q !== urlQ) setParam("q", q); }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  const query = useMemo(() => ({ status, q: urlQ, camp }), [status, urlQ, camp]);
  const list = useAdmQuery<PostsData>("posts", { query });
  const d = list.data;

  // Chọn nhiều
  const [sel, setSel] = useState<string[] | null>(null);
  const [sheet, setSheet] = useState<"bulk" | "when" | null>(null);
  const posts = useMemo(() => d?.posts ?? [], [d]);
  const chosen = useMemo(() => (sel ?? []).filter((id) => posts.some((p) => p.id === id)), [sel, posts]);
  const selectable = !!d && (d.canWrite || d.canDelete);
  const toggle = (id: string) => setSel((c) => { const a = c ?? []; return a.includes(id) ? a.filter((x) => x !== id) : [...a, id]; });
  const allOn = chosen.length > 0 && chosen.length === Math.min(posts.length, MAX_BULK);

  const bulkM = useAdmAction<{ message?: string }>("posts", { refresh: REFRESH, ok: (r) => r.data?.message ?? "Đã áp dụng" });
  const bulk = async (act: string) => {
    if (!chosen.length || bulkM.isPending) return;
    if (act === "delete" && !(await confirmTg(`Xoá vĩnh viễn ${chosen.length} bài đã chọn? Không thể khôi phục.`))) return;
    if (act === "archived" && !(await confirmTg(`Lưu trữ ${chosen.length} bài? Bài sẽ ẩn khỏi website.`))) return;
    bulkM.mutate({ form: { intent: "bulk", to: act, type: "post", ids: chosen.slice(0, MAX_BULK) } }, {
      onSuccess: () => { haptic("ok"); setSheet(null); setSel(null); },
    });
  };

  // Đăng / hẹn giờ nhanh (chỉ chủ site — lệnh riêng của app)
  const pub = useApiAction("publish");
  const sched = useApiAction("schedule");
  const [fast, setFast] = useState(false);
  const [phrase, setPhrase] = useState("");
  const w = useWhen(phrase, api);
  const runFast = async (kind: "publish" | "schedule") => {
    if (!chosen.length || fast) return;
    if (kind === "publish" && !(await confirmTg(`Đăng ngay ${chosen.length} bài đã chọn?`))) return;
    setFast(true);
    let okN = 0;
    try {
      for (const id of chosen) {
        if (kind === "publish") await pub.mutateAsync({ id }); else await sched.mutateAsync({ id, when: phrase });
        okN++;
      }
    } catch { /* thông báo lỗi đã hiện */ }
    setFast(false);
    if (okN) {
      haptic("ok");
      say(kind === "publish" ? `Đã đăng ${okN} bài` : `Đã hẹn giờ ${okN} bài`);
      await refresh(...REFRESH);
      setSheet(null); setSel(null); setPhrase("");
    }
  };

  // AI viết bài
  const [aiOpen, setAiOpen] = useState(false);
  const [idea, setIdea] = useState("");
  const [writing, setWriting] = useState(false);
  const [live, setLive] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const canWrite = idea.trim().length >= 5;
  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [live]);
  useEffect(() => () => abort.current?.abort(), []);
  const write = async () => {
    if (writing || !canWrite) return;
    const ac = new AbortController();
    abort.current = ac;
    setWriting(true); setLive("");
    try {
      const r = await streamPost(idea.trim(), ac.signal, setLive);
      haptic("ok");
      say(`Đã viết xong: ${r.title}`);
      setIdea(""); setAiOpen(false);
      await refresh(...REFRESH);
      nav(to("posts", r.id));
    } catch (e) {
      if (e instanceof ApiError) say(e.message, "error", () => void write());
      else say("Đã dừng viết bài.", "info");
    } finally { setWriting(false); setLive(null); abort.current = null; }
  };

  const filtered = !!(status || camp || urlQ);
  const showNew = !d || d.canWrite;
  const when = (p: PostRow) => p.published_at && p.status === "scheduled" ? `Hẹn lúc ${fmtDateTime(p.published_at)}`
    : p.published_at && p.status === "published" ? `Đăng ${fmtDateTime(p.published_at)}` : `Sửa ${fmtDateTime(p.updated_at)}`;

  return (
    <Screen title="Bài viết" right={selectable && posts.length > 0 ? (
      <Btn icon={sel ? X : CheckSquare} onClick={() => setSel(sel ? null : [])}>{sel ? "Xong" : "Chọn"}</Btn>
    ) : undefined}>
      <div className="mb-3 grid grid-cols-2 gap-2">
        {boot.ai && <Btn icon={Sparkles} full onClick={() => setAiOpen((v) => !v)}>Viết bằng AI</Btn>}
        {showNew && <Btn icon={FilePlus} full className={boot.ai ? "" : "col-span-2"} onClick={() => nav(to("posts", "new"))}>Tạo bài trống</Btn>}
      </div>

      {boot.ai && aiOpen && (
        <Card className="mb-3">
          <Field label="Bạn muốn viết về gì?" hint="Gõ ý chính, AI viết bài từ 2.500 từ rồi lưu thành bản nháp. Thường mất khoảng một phút.">
            <textarea className="input min-h-[88px] w-full" rows={3} maxLength={3000} disabled={writing} value={idea} onChange={(e) => setIdea(e.target.value)} placeholder="Ví dụ: 5 sai lầm khi mở quán cà phê nhỏ" />
          </Field>
          <Btn kind="primary" full icon={Sparkles} loading={writing} disabled={!canWrite} onClick={() => void write()}>{writing ? "AI đang viết…" : "AI viết bài"}</Btn>
        </Card>
      )}
      {live !== null && (
        <Card className="mb-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[13px] text-muted"><Sparkles size={14} />AI đang viết…</span>
            <Btn icon={Square} onClick={() => abort.current?.abort()}>Dừng</Btn>
          </div>
          <div ref={box} className="max-h-64 overflow-y-auto">
            {live ? <Md text={live} /> : <div className="grid gap-2"><Sk h={14} w="60%" /><Sk h={12} /><Sk h={12} w="85%" /></div>}
          </div>
        </Card>
      )}
      <MainAction text={writing ? "AI đang viết…" : "AI viết bài"} icon={Sparkles} enabled={canWrite && !writing} loading={writing} onClick={() => void write()}
        visible={boot.ai && aiOpen && !sheet && !sel && live === null && canWrite} />

      <Seg value={status} onChange={(v) => setParam("status", v)} options={TABS.map(([value, label]) => ({ value, label, count: d?.counts[value] ?? undefined }))} />
      <SearchBox value={qIn} onChange={setQIn} placeholder="Tìm theo tiêu đề…" />
      <Seg value={camp} onChange={(v) => setParam("camp", v)} options={CAMPS.map(([value, label]) => ({ value, label }))} />

      <QueryView q={list} skeleton={<SkRows n={6} />}
        empty={{ when: (x) => !x.posts.length, icon: FileText, text: filtered ? "Không tìm thấy bài nào." : "Chưa có bài nào. Hãy tạo bài đầu tiên.",
          action: filtered ? "Xoá bộ lọc" : showNew ? "Tạo bài trống" : undefined,
          onAction: filtered ? () => { setQIn(""); setSp({}, { replace: true }); } : () => nav(to("posts", "new")) }}>
        {(x) => (
          <List>
            {x.posts.map((p) => {
              const on = chosen.includes(p.id);
              const sub = (
                <>
                  <StatusBadge s={p.status} /> · {when(p)}
                  {p.campaign && CAMP[p.campaign] ? ` · ${CAMP[p.campaign]}` : ""}{p.langs?.includes("en") ? " · Có tiếng Anh" : ""}
                </>
              );
              const media = sel ? (
                <span className={`grid size-6 shrink-0 place-items-center rounded-full border-2 ${on ? "border-accent bg-accent text-[var(--accent-ink)]" : "border-line"}`}>{on && <Check size={14} />}</span>
              ) : undefined;
              return sel
                ? <Row key={p.id} title={p.title || "(chưa có tiêu đề)"} sub={sub} media={media} selected={on} onClick={() => toggle(p.id)} />
                : <Row key={p.id} title={p.title || "(chưa có tiêu đề)"} sub={sub} to={to("posts", p.id)} />;
            })}
          </List>
        )}
      </QueryView>

      {sel && (
        <div className="sticky bottom-[calc(var(--tabbar-h,64px)+8px)] z-10 mt-3 flex items-center gap-2 rounded-2xl bg-paper p-2 shadow-lg">
          <b className="min-w-0 flex-1 truncate px-2 text-[14px]">Đã chọn {chosen.length}</b>
          <Btn onClick={() => setSel(allOn ? [] : posts.slice(0, MAX_BULK).map((p) => p.id))}>{allOn ? "Bỏ hết" : posts.length > MAX_BULK ? `Chọn ${MAX_BULK} đầu` : "Chọn hết"}</Btn>
          <Btn kind="primary" disabled={!chosen.length} onClick={() => setSheet("bulk")}>Thao tác</Btn>
        </div>
      )}

      <Sheet open={sheet === "bulk"} onClose={() => setSheet(null)} title={`${chosen.length} bài đã chọn`}>
        <List>
          {owner && <Row icon={Rocket} title="Đăng ngay" sub="Bài lên website ngay bây giờ" onClick={() => void runFast("publish")} />}
          {owner && <Row icon={Clock} title="Hẹn giờ đăng" sub="Chọn ngày giờ sẽ đăng" onClick={() => setSheet("when")} />}
          {d?.canWrite && status === "archived" && <Row icon={Undo2} title="Khôi phục về bản nháp" onClick={() => void bulk("restore")} />}
          {d?.canWrite && status !== "draft" && status !== "archived" && <Row icon={FileText} title="Chuyển về bản nháp" onClick={() => void bulk("draft")} />}
          {d?.canWrite && status !== "review" && status !== "archived" && <Row icon={Eye} title="Chuyển sang chờ duyệt" onClick={() => void bulk("review")} />}
          {d?.canWrite && status !== "archived" && <Row icon={Archive} title="Lưu trữ" sub="Bài sẽ ẩn khỏi website" onClick={() => void bulk("archived")} />}
          {d?.canDelete && <Row danger icon={Trash2} title="Xoá vĩnh viễn" onClick={() => void bulk("delete")} />}
        </List>
        {(bulkM.isPending || fast) && <p className="mt-2 flex items-center gap-2 text-[13px] text-muted"><Spinner />Đang xử lý…</p>}
      </Sheet>

      <Sheet open={sheet === "when"} onClose={() => setSheet(null)} title="Hẹn giờ đăng"
        footer={<Btn kind="primary" full loading={fast} disabled={!w.at} onClick={() => void runFast("schedule")}>Hẹn giờ {chosen.length} bài</Btn>}>
        <p className="mb-2 text-[13px] text-muted">Giờ Việt Nam. Chọn nhanh hoặc tự gõ.</p>
        <div className="mb-3 flex flex-wrap gap-1.5">
          {QUICK_WHEN.map((s) => (
            <button key={s} type="button" onClick={() => { haptic("tap"); setPhrase(s); }}
              className={`h-9 rounded-full px-3.5 text-[14px] font-medium ${phrase === s ? "bg-accent text-[var(--accent-ink)]" : "bg-fill"}`}>{s}</button>
          ))}
        </div>
        <input className="input w-full" value={phrase} onChange={(e) => setPhrase(e.target.value)} placeholder="Ví dụ: mai 8h30, 15/12 9:00" aria-label="Thời điểm đăng" />
        {phrase.trim() && (
          <p className={`mt-2 text-[13px] ${w.at ? "text-success" : "text-muted"}`}>{w.checking ? "Đang hiểu…" : w.at ? `Sẽ đăng lúc ${fmtDateTime(w.at)}` : "Chưa hiểu thời điểm này"}</p>
        )}
      </Sheet>
    </Screen>
  );
}
