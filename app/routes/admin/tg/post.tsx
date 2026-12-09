// /admin/tg/posts/:id — Trình sửa bài viết (id = new để tạo). Hai ngôn ngữ, xem trước, ảnh bìa, đăng/hẹn giờ, AI.
import { useEffect, useMemo, useRef, useState } from "react";
import { useBlocker, useNavigate, useParams, useSearchParams } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Archive, CircleAlert, CircleCheck, Globe, ImageIcon, Rocket, Sparkles, Trash2, Undo2, X } from "lucide-react";
import { LANGS, LANG_NAMES, localePath, type Lang } from "~/lib/i18n";
import { renderMarkdown, wordCount } from "~/lib/markdown";
import { slugify } from "~/lib/slug";
import { fmtDateTime, fmtDay, nowTs, parseVN } from "~/lib/time";
import { seoChecks } from "~/components/admin/SeoCheck";
import { admKey, confirmTg, haptic, idFromRedirect, tg, to, useAdmAction, useAdmQuery, useTg } from "~/components/tg/core";
import { MediaPick } from "~/components/tg/MediaPick";
import { PostAi, type PostTr } from "~/components/tg/parts/post-ai";
import { Badge, Btn, Card, Field, Group, List, MainAction, Note, QueryView, Row, Screen, Seg, Select, Sk, SkForm, StatusBadge } from "~/components/tg/ui";

type Raw = Partial<Record<keyof PostTr, string | null>>;
type EditData = {
  post: { id: string; status: string; cover_media: string | null; category_id: string | null; campaign: string | null; published_at: number | null; type: string } | null;
  type: string;
  trs: Record<string, Raw>;
  tags: string;
  cats: { id: string; name: string }[];
  cover: { id: string; url: string | null } | null;
  revisions: { id: number; lang: string; title: string; at: number; user: string | null }[];
  canPublish: boolean;
};
type Tab = "content" | "settings" | "ai";

const emptyTr = (r?: Raw): PostTr => ({
  title: r?.title ?? "", slug: r?.slug ?? "", excerpt: r?.excerpt ?? "", body: r?.body ?? "", seo_title: r?.seo_title ?? "", seo_desc: r?.seo_desc ?? "",
  author_note: r?.author_note ?? "", author_note_by: r?.author_note_by === "ai" ? "ai" : r?.author_note_by === "author" ? "author" : "",
});
const initTrs = (d: EditData) => Object.fromEntries(LANGS.map((l) => [l, emptyTr(d.trs[l])])) as Record<Lang, PostTr>;
/** Giây Unix → "YYYY-MM-DDTHH:mm" theo giờ Việt Nam (cho ô chọn ngày giờ) */
const toLocalInput = (ts: number | null | undefined) => (ts ? new Date((ts + 7 * 3600) * 1000).toISOString().slice(0, 16) : "");

const CAMPAIGNS = [{ value: "", label: "Chưa gắn" }, { value: "owner", label: "Chủ quán" }, { value: "gamer", label: "Cộng đồng game" }];

export default function PostScreen() {
  const { id = "new" } = useParams();
  const [sp] = useSearchParams();
  const isPage = id === "new" && sp.get("type") === "page";
  const q = useAdmQuery<EditData>("post", { params: { id }, query: id === "new" ? { type: isPage ? "page" : "post" } : undefined });
  if (!q.data) {
    return (
      <Screen title={id === "new" ? "Bài mới" : "Sửa bài"} back>
        <QueryView q={q} skeleton={<PostSkeleton />}>{() => null}</QueryView>
      </Screen>
    );
  }
  return <Editor key={id} id={id} data={q.data} />;
}

function PostSkeleton() {
  return (
    <div aria-busy="true">
      <div className="mb-3 flex gap-1.5"><Sk h={36} w={92} r={18} /><Sk h={36} w={92} r={18} /></div>
      <div className="mb-4 flex gap-1.5"><Sk h={36} w={110} r={18} /><Sk h={36} w={90} r={18} /></div>
      <SkForm n={2} />
      <div className="mt-4"><Sk h={300} r={14} /></div>
    </div>
  );
}

function Editor({ id, data }: { id: string; data: EditData }) {
  const { boot, say } = useTg();
  const nav = useNavigate();
  const qc = useQueryClient();
  const [sp, setSp] = useSearchParams();
  const isNew = !data.post;
  const isPost = data.type !== "page";
  const rawTab = sp.get("tab");
  const tab: Tab = rawTab === "settings" ? "settings" : rawTab === "ai" && boot.ai ? "ai" : "content";
  const setTab = (t: Tab) => setSp((p) => { const n = new URLSearchParams(p); if (t === "content") n.delete("tab"); else n.set("tab", t); return n; }, { replace: true });

  const [lang, setLang] = useState<Lang>("vi");
  const [trs, setTrs] = useState(() => initTrs(data));
  const [status, setStatus] = useState(data.post?.status ?? "draft");
  const [when, setWhen] = useState(toLocalInput(data.post?.published_at));
  const [cover, setCover] = useState(data.cover);
  const [cat, setCat] = useState(data.post?.category_id ?? "");
  const [camp, setCamp] = useState(data.post?.campaign ?? "");
  const [tags, setTags] = useState(data.tags);
  const [preview, setPreview] = useState(false);
  const [media, setMedia] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [rev, setRev] = useState(0);
  const dirtyRef = useRef(false);
  const synced = useRef({ data, rev });

  const touch = () => { dirtyRef.current = true; setDirty(true); };
  const clean = () => { dirtyRef.current = false; setDirty(false); };

  // Dữ liệu máy chủ đổi (sau khi lưu, đường dẫn do máy chủ tạo…) và không có gì đang sửa dở → nạp lại vào form
  useEffect(() => {
    if (synced.current.data === data && synced.current.rev === rev) return;
    if (dirtyRef.current) return;
    synced.current = { data, rev };
    setTrs(initTrs(data)); setStatus(data.post?.status ?? "draft"); setWhen(toLocalInput(data.post?.published_at));
    setCover(data.cover); setCat(data.post?.category_id ?? ""); setCamp(data.post?.campaign ?? ""); setTags(data.tags);
  }, [data, rev]);

  // Rời màn khi còn thay đổi chưa lưu → hỏi lại
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirtyRef.current && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (blocker.state !== "blocked") return;
    void confirmTg("Bỏ các thay đổi chưa lưu?").then((ok) => { if (ok) blocker.proceed(); else blocker.reset(); });
  }, [blocker]);

  const save = useAdmAction<{ message?: string }>("post", {
    refresh: ["posts", "post", "dashboard", "api:boot"],
    ok: (r) => (r.redirect ? (isPost ? "Đã tạo bài" : "Đã tạo trang") : r.data?.message ?? "Đã lưu"),
  });
  const del = useAdmAction("post", { refresh: ["posts", "dashboard", "api:boot"], ok: "Đã xoá" });
  const noteAi = useAdmAction<{ text?: string }>("ai", { refresh: [] });
  const busy = save.isPending || del.isPending;

  const cur = trs[lang];
  const set = (patch: Partial<PostTr>, l: Lang = lang) => { setTrs((s) => ({ ...s, [l]: { ...s[l], ...patch } })); touch(); };
  const hasTitle = LANGS.some((l) => trs[l].title.trim());
  const savedStatus = data.post?.status ?? "draft";
  const when24 = when ? parseVN(when) : null;

  const doSave = async (over?: { status?: string; when?: string }) => {
    if (busy) return;
    const st = over?.status ?? status;
    const wh = over?.when ?? when;
    if (!hasTitle) { say("Cần nhập ít nhất một tiêu đề.", "error"); return; }
    if (st === "scheduled" || st === "published") {
      if (wh && parseVN(wh) === null) { say("Giờ đăng chưa đúng, chọn lại nhé.", "error"); return; }
      if (st === "scheduled" && !wh) { say("Hẹn giờ cần chọn thời điểm đăng.", "error"); setTab("settings"); return; }
      if (st === "scheduled" && (parseVN(wh) ?? 0) <= nowTs()) { say("Hẹn giờ cần thời điểm trong tương lai.", "error"); setTab("settings"); return; }
    }
    const fd = new FormData();
    fd.set("intent", "save"); fd.set("type", data.type); fd.set("status", st);
    if ((st === "scheduled" || st === "published") && wh) fd.set("published_at", wh);
    // "Đăng ngay" một bài đang hẹn giờ: máy chủ giữ giờ hẹn cũ nếu không gửi giờ → gửi giờ hiện tại
    else if (st === "published" && over?.when === "") fd.set("published_at", fmtDateTime(nowTs()));
    fd.set("cover_media", cover?.id ?? ""); fd.set("category_id", cat); fd.set("campaign", camp); fd.set("tags", tags);
    for (const l of LANGS) for (const [k, v] of Object.entries(trs[l])) fd.set(l + "." + k, v);
    try {
      const r = await save.mutateAsync({ params: { id }, form: fd });
      haptic("ok");
      clean();
      if (isNew) {
        const nid = idFromRedirect(r.redirect);
        nav(nid ? to("posts", nid) : to("posts"), { replace: true });
        return;
      }
      setRev((n) => n + 1);
    } catch { haptic("err"); }
  };

  const remove = async () => {
    if (!(await confirmTg(isPost ? "Xoá hẳn bài này? Không thể khôi phục." : "Xoá hẳn trang này? Không thể khôi phục."))) return;
    try {
      await del.mutateAsync({ params: { id }, form: { intent: "delete" } });
      haptic("ok");
      clean();
      nav(to("posts"), { replace: true });
      qc.removeQueries({ queryKey: admKey("post", { params: { id }, query: undefined }) });
    } catch { haptic("err"); }
  };

  const writeNote = async () => {
    try {
      const r = await noteAi.mutateAsync({ params: { task: "author_note" }, json: { lang, title: cur.title, text: cur.body, existing: cur.author_note, today: fmtDay(nowTs()) }, ms: 90000 });
      set({ author_note: (r.data.text ?? "").trim(), author_note_by: "ai" });
      haptic("ok");
    } catch { /* thông báo lỗi đã hiện */ }
  };

  const origin = boot.site.replace(/\/$/, "");
  const liveLang: Lang = data.trs.vi?.slug ? "vi" : "en";
  const liveSlug = data.trs[liveLang]?.slug ?? "";
  const liveUrl = data.post?.status === "published" && liveSlug ? origin + localePath(liveLang, (isPost ? "/blog/" : "/p/") + liveSlug) : null;
  const openUrl = (u: string) => { const t = tg(); if (t?.openLink) t.openLink(u); else window.open(u, "_blank"); };

  const statusOpts = [
    { value: "draft", label: "Bản nháp" }, { value: "review", label: "Chờ duyệt" },
    ...(data.canPublish ? [{ value: "scheduled", label: "Hẹn giờ đăng" }, { value: "published", label: "Đăng" }, { value: "archived", label: "Cất đi" }] : []),
  ];
  const saveText = status === "published" ? "Lưu và đăng" : status === "scheduled" ? "Lưu và hẹn giờ" : isNew ? (isPost ? "Tạo bài" : "Tạo trang") : "Lưu";

  const html = useMemo(() => (preview ? renderMarkdown(cur.body) : ""), [preview, cur.body]);
  const words = wordCount(cur.body);
  const checks = useMemo(() => (isPost ? seoChecks(cur, !!cover) : []), [isPost, cur, cover]);
  const score = checks.length ? Math.round((checks.filter((c) => c.ok).length / checks.length) * 100) : 0;

  const tabs: { value: Tab; label: React.ReactNode }[] = [
    { value: "content", label: "Nội dung" }, { value: "settings", label: "Cài đặt" },
    ...(boot.ai ? [{ value: "ai" as Tab, label: <span className="inline-flex items-center gap-1"><Sparkles size={14} />AI</span> }] : []),
  ];

  return (
    <Screen back title={cur.title || trs.vi.title || (isNew ? (isPost ? "Bài mới" : "Trang mới") : isPost ? "Sửa bài" : "Sửa trang")}
      right={liveUrl ? <button type="button" aria-label="Xem bài trên web" onClick={() => openUrl(liveUrl)} className="grid size-11 place-items-center rounded-full text-[var(--link)] active:bg-fill"><Globe size={20} /></button> : undefined}>
      <div className="mb-3 flex min-h-6 flex-wrap items-center gap-2">
        {isNew ? <Badge>Chưa lưu</Badge> : <StatusBadge s={savedStatus} />}
        {dirty && !isNew && <Badge tone="accent">Có thay đổi chưa lưu</Badge>}
      </div>

      <Seg value={tab} onChange={setTab} options={tabs} />
      {tab !== "settings" && (
        <Seg value={lang} onChange={setLang} options={LANGS.map((l) => ({ value: l, label: LANG_NAMES[l] + (trs[l].title ? "" : " (trống)") }))} />
      )}

      {tab === "content" && (
        <>
          <Card className="mb-4">
            <Field label="Tiêu đề">
              <input className="input !text-[17px] !font-semibold" value={cur.title} maxLength={200} placeholder="Tiêu đề" aria-label="Tiêu đề" onChange={(e) => set({ title: e.target.value })} />
            </Field>
            <Field label="Tóm tắt (không bắt buộc)" hint={cur.excerpt.length + "/500"}className="!mb-0">
              <textarea className="input min-h-20" value={cur.excerpt} maxLength={500} onChange={(e) => set({ excerpt: e.target.value })} />
            </Field>
          </Card>

          <Group title={"Nội dung · " + words + " từ"}
            right={<div className="flex rounded-full bg-fill p-0.5 text-[13px] font-medium">
              {[false, true].map((p) => (
                <button key={String(p)} type="button" onClick={() => { haptic("tap"); setPreview(p); }}
                  className={"h-8 rounded-full px-3 " + (preview === p ? "bg-paper text-ink shadow-sm" : "text-muted")}>{p ? "Xem trước" : "Soạn"}</button>
              ))}
            </div>}>
            {preview ? (
              cur.body.trim()
                ? <Card><div className="prose-cms min-w-0 break-words [&_img]:h-auto [&_img]:max-w-full [&_pre]:overflow-x-auto [&_table]:block [&_table]:overflow-x-auto" dangerouslySetInnerHTML={{ __html: html }} /></Card>
                : <Card><p className="py-6 text-center text-[14px] text-muted">Chưa có nội dung để xem.</p></Card>
            ) : (
              <textarea className="input min-h-[55dvh] w-full !text-[16px]" value={cur.body} maxLength={200000} aria-label="Nội dung bài"
                placeholder="Viết nội dung ở đây. Hỗ trợ định dạng Markdown." onChange={(e) => set({ body: e.target.value })} />
            )}
          </Group>

          {isPost && (
            <Group title="Cảm nhận của tác giả">
              <Card>
                <div className="mb-2 flex min-h-8 flex-wrap items-center gap-2">
                  {cur.author_note && <Badge tone={cur.author_note_by === "ai" ? "accent" : "ok"}>{cur.author_note_by === "ai" ? "AI viết" : "Bạn viết"}</Badge>}
                  {boot.ai && (
                    <Btn className="ml-auto !min-h-11" icon={Sparkles} loading={noteAi.isPending} disabled={cur.body.trim().length < 200} onClick={() => void writeNote()}>
                      {cur.author_note ? "AI viết lại" : "AI viết giúp"}
                    </Btn>
                  )}
                </div>
                <textarea className="input min-h-28" value={cur.author_note} maxLength={2000} aria-label="Cảm nhận của tác giả"
                  placeholder="Vài dòng cảm nhận của bạn. Để trống thì AI viết khi đăng bài."
                  onChange={(e) => set({ author_note: e.target.value, author_note_by: "author" })} />
                <p className="mt-2 text-[12px] text-muted">Phần do AI viết sẽ được ghi rõ trên bài.</p>
              </Card>
            </Group>
          )}

          <Group title="Hiển thị trên Google">
            <Card>
              <Field label="Tiêu đề trên Google (không bắt buộc)" hint={cur.seo_title.length + "/120"}>
                <input className="input" value={cur.seo_title} maxLength={120} onChange={(e) => set({ seo_title: e.target.value })} />
              </Field>
              <Field label="Mô tả trên Google (không bắt buộc)" hint={cur.seo_desc.length + "/300"}>
                <textarea className="input min-h-20" value={cur.seo_desc} maxLength={300} placeholder="Một hai câu nói bài này có gì" onChange={(e) => set({ seo_desc: e.target.value })} />
              </Field>
              <Field label="Đường dẫn bài" hint={cur.slug ? undefined : cur.title ? "Để trống sẽ là: " + slugify(cur.title) : "Để trống sẽ tự tạo từ tiêu đề"} className="!mb-0">
                <input className="input" value={cur.slug} maxLength={100} autoCapitalize="none" autoCorrect="off" onChange={(e) => set({ slug: e.target.value })} />
              </Field>
            </Card>
          </Group>

          {isPost && (
            <Group title="Bài này lên Google tốt chưa?" right={<span className={"text-[13px] font-semibold " + (score >= 80 ? "text-success" : score >= 50 ? "text-warning" : "text-danger")}>{score}/100 điểm</span>}>
              <Card className="grid gap-2.5 text-[13px]">
                {checks.map((c) => (
                  <div key={c.label} className="flex items-start gap-2">
                    {c.ok ? <CircleCheck size={16} className="mt-0.5 shrink-0 text-success" aria-hidden /> : <CircleAlert size={16} className="mt-0.5 shrink-0 text-warning" aria-hidden />}
                    <span className={"min-w-0 " + (c.ok ? "text-muted" : "")}>{c.label}</span>
                  </div>
                ))}
              </Card>
            </Group>
          )}
        </>
      )}

      {tab === "settings" && (
        <>
          <Group title="Đăng bài">
            <Card>
              {!data.canPublish && <Note>Bạn chỉ lưu được bản nháp hoặc gửi chờ duyệt. Người có quyền sẽ đăng giúp.</Note>}
              <Field label="Trạng thái">
                <Select label="Trạng thái" value={status} options={statusOpts} onChange={(v) => { setStatus(v); touch(); }} />
              </Field>
              {data.canPublish && (status === "scheduled" || status === "published") && (
                <Field label={status === "scheduled" ? "Hẹn đăng lúc (giờ Việt Nam)" : "Thời điểm đăng (không bắt buộc)"}
                  hint={when24 ? "Đăng lúc " + fmtDateTime(when24) : status === "published" ? "Để trống sẽ đăng ngay khi lưu." : "Chọn thời điểm trong tương lai."} className="!mb-0">
                  <input type="datetime-local" className="input w-full min-w-0" value={when} onChange={(e) => { setWhen(e.target.value); touch(); }} />
                </Field>
              )}
            </Card>
          </Group>

          {isPost && (
            <Group title="Phân loại">
              <Card>
                <Field label="Chuyên mục">
                  <Select label="Chuyên mục" value={cat} options={[{ value: "", label: "Không chọn" }, ...data.cats.map((c) => ({ value: c.id, label: c.name }))]} onChange={(v) => { setCat(v); touch(); }} />
                </Field>
                <Field label="Chiến dịch">
                  <Select label="Chiến dịch" value={camp} options={CAMPAIGNS} onChange={(v) => { setCamp(v); touch(); }} />
                </Field>
                <Field label="Thẻ gắn bài" hint="Cách nhau bằng dấu phẩy, tối đa 12 thẻ." className="!mb-0">
                  <input className="input" value={tags} autoCapitalize="none" placeholder="Ví dụ: máy lạnh, mẹo hay" onChange={(e) => { setTags(e.target.value); touch(); }} />
                </Field>
              </Card>
            </Group>
          )}

          <Group title="Ảnh bìa">
            <Card className="grid gap-3">
              {cover?.url
                ? <img src={cover.url} alt="Ảnh bìa" className="aspect-video w-full rounded-xl bg-fill object-cover" />
                : <div className="grid aspect-video w-full place-items-center rounded-xl bg-fill text-muted"><ImageIcon size={28} /></div>}
              <div className="flex flex-wrap gap-2">
                <Btn icon={ImageIcon} onClick={() => setMedia(true)}>{cover ? "Đổi ảnh" : "Chọn ảnh"}</Btn>
                {cover && <Btn kind="danger" icon={X} onClick={() => { setCover(null); touch(); }}>Bỏ ảnh</Btn>}
              </div>
            </Card>
          </Group>

          {!isNew && data.canPublish && (
            <Group title="Thao tác nhanh (lưu ngay)">
              <List>
                {savedStatus !== "published" && <Row icon={Rocket} title="Đăng ngay" onClick={async () => { if (!busy && (await confirmTg("Lưu và đăng bài này ngay?"))) void doSave({ status: "published", when: "" }); }} />}
                {savedStatus !== "published" && <Row icon={Sparkles} title="Hẹn giờ đăng" sub="Chọn giờ ở mục Đăng bài phía trên" onClick={() => { setStatus("scheduled"); touch(); window.scrollTo({ top: 0, behavior: "smooth" }); }} />}
                {savedStatus !== "draft" && <Row icon={Undo2} title="Về bản nháp" onClick={() => void doSave({ status: "draft" })} />}
                {savedStatus !== "archived" && <Row icon={Archive} title="Cất đi" sub="Bài sẽ ẩn khỏi website" onClick={async () => { if (!busy && (await confirmTg("Cất bài này đi? Bài sẽ ẩn khỏi website."))) void doSave({ status: "archived" }); }} />}
              </List>
            </Group>
          )}

          {liveUrl && (
            <Group>
              <List><Row icon={Globe} title="Xem bài trên web" onClick={() => openUrl(liveUrl)} /></List>
            </Group>
          )}

          {data.revisions.length > 0 && (
            <Group title={"Lịch sử sửa (" + data.revisions.length + ")"}>
              <List>
                {data.revisions.map((r) => (
                  <Row key={r.id} title={r.title || "(không có tiêu đề)"} sub={LANG_NAMES[r.lang as Lang] + " · " + fmtDateTime(r.at) + " · " + (r.user ?? "?")} />
                ))}
              </List>
            </Group>
          )}

          {!isNew && (
            <Group>
              <Btn kind="danger" full icon={Trash2} loading={del.isPending} disabled={busy} onClick={() => void remove()}>{isPost ? "Xoá bài" : "Xoá trang"}</Btn>
            </Group>
          )}
        </>
      )}

      {tab === "ai" && boot.ai && (
        <PostAi lang={lang} cur={cur} postId={isNew ? "" : id} tags={tags} setTags={(t) => { setTags(t); touch(); }} set={set} setLang={setLang} goContent={() => setTab("content")} />
      )}

      <MainAction text={save.isPending ? "Đang lưu…" : saveText} loading={save.isPending} enabled={hasTitle && !busy} visible={(dirty || isNew) && !media && tab !== "ai"} onClick={() => void doSave()} />

      <MediaPick open={media} onClose={() => setMedia(false)} current={cover?.id} onPick={(m) => { setCover({ id: m.id, url: m.url }); touch(); }} />
    </Screen>
  );
}
