// Trợ lý AI trong trình sửa bài (app Telegram): chạy tác vụ → xem kết quả → bấm dùng.
import { useState } from "react";
import { Check, Copy, Sparkles } from "lucide-react";
import type { SeoSuggestion } from "~/lib/ai.server";
import { LANG_NAMES, type Lang } from "~/lib/i18n";
import { haptic, useAdmAction, useTg } from "~/components/tg/core";
import { Btn, Card, Field, Group, Md, Sk } from "~/components/tg/ui";

export type PostTr = { title: string; slug: string; excerpt: string; body: string; seo_title: string; seo_desc: string; author_note: string; author_note_by: "author" | "ai" | "" };

type Out = { task: string; text: string; data: unknown };
type Tool = { task: string; label: string; need?: "body" | "topic"; input: () => Record<string, string> };
const esc = (s: string) => s.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&");

export function PostAi({ lang, cur, postId, tags, setTags, set, setLang, goContent }: {
  lang: Lang; cur: PostTr; postId: string; tags: string;
  setTags: (t: string) => void; set: (p: Partial<PostTr>, l?: Lang) => void; setLang: (l: Lang) => void; goContent: () => void;
}) {
  const { say } = useTg();
  const [topic, setTopic] = useState("");
  const [out, setOut] = useState<Out | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const ai = useAdmAction<{ text?: string; data?: unknown }>("ai", { refresh: [] });
  const other: Lang = lang === "vi" ? "en" : "vi";

  const run = async (t: Tool) => {
    setBusy(t.task);
    try {
      const r = await ai.mutateAsync({ params: { task: t.task }, json: { lang, ...t.input() }, ms: t.task === "draft" ? 240000 : 120000 });
      haptic("ok");
      setOut({ task: t.task, text: r.data.text ?? "", data: r.data.data });
    } catch { /* thông báo lỗi đã hiện */ } finally { setBusy(null); }
  };

  const tools: Tool[] = [
    { task: "draft", label: "Viết bài từ chủ đề", need: "topic", input: () => ({ topic }) },
    { task: "outline", label: "Lập dàn ý", input: () => ({ topic: topic || cur.title }) },
    { task: "rewrite", label: "Viết lại cho mượt", need: "body", input: () => ({ text: cur.body }) },
    { task: "excerpt", label: "Viết tóm tắt", need: "body", input: () => ({ text: cur.body }) },
    { task: "seo_full", label: "Tối ưu hiển thị trên Google", need: "body", input: () => ({
      postId, title: cur.title, text: cur.body,
      current: [cur.slug && "slug: " + cur.slug, cur.seo_title && "seo_title: " + cur.seo_title, cur.seo_desc && "seo_desc: " + cur.seo_desc, cur.excerpt && "excerpt: " + cur.excerpt, tags && "tags: " + tags].filter(Boolean).join("\n"),
    }) },
    { task: "seo", label: "Gợi ý tiêu đề và mô tả Google", need: "body", input: () => ({ text: cur.title + "\n\n" + cur.body }) },
    { task: "translate", label: "Dịch sang " + LANG_NAMES[other], need: "body", input: () => ({ to: other, title: cur.title, text: cur.body }) },
    { task: "author_note", label: "Viết cảm nhận tác giả", need: "body", input: () => ({ title: cur.title, text: cur.body, existing: cur.author_note }) },
  ];

  const full = out?.task === "seo_full" ? (out.data as SeoSuggestion | null) : null;
  const seo = out?.task === "seo" ? (out.data as { title?: string; description?: string } | null) : null;
  const done = (m: string) => { haptic("ok"); say(m, "ok"); };

  const applyFull = (s: SeoSuggestion) => {
    let body = cur.body;
    // Chỉ thay mô tả của đúng ảnh AI đã xem, giữ nguyên đường dẫn ảnh
    for (const x of s.alts) body = body.replace(new RegExp("!\\[[^\\]]*\\]\\(" + esc(x.src), "g"), "![" + x.alt + "](" + x.src);
    set({ slug: s.slug, seo_title: s.seo_title, seo_desc: s.seo_desc, excerpt: s.excerpt || cur.excerpt, body, ...(cur.title ? {} : { title: s.title }) });
    if (s.tags.length) setTags(s.tags.join(", "));
    done("Đã dùng gợi ý. Đọc lại rồi bấm lưu.");
  };
  const applyTranslate = () => {
    if (!out) return;
    const [first, ...rest] = out.text.split("\n");
    set({ title: first.replace(/^#+\s*|^TIÊU ĐỀ:\s*|^TITLE:\s*/i, "").trim(), body: rest.join("\n").trim(), slug: "" }, other);
    setLang(other); goContent(); done("Đã đưa vào bản " + LANG_NAMES[other] + ". Đọc lại rồi bấm lưu.");
  };
  const copy = () => { void navigator.clipboard?.writeText(out?.text ?? "").then(() => say("Đã sao chép", "ok"), () => say("Không sao chép được", "error")); };

  return (
    <>
      <Group title={"Nhờ AI (bản " + LANG_NAMES[lang] + ")"}>
        <Card>
          <Field label="Bạn muốn viết về gì? (không bắt buộc)">
            <textarea className="input min-h-20" placeholder="Ví dụ: cách chọn máy lạnh cho phòng nhỏ" value={topic} maxLength={2000} onChange={(e) => setTopic(e.target.value)} />
          </Field>
          <div className="grid gap-2">
            {tools.map((t) => (
              <Btn key={t.task} icon={Sparkles} className="!justify-start text-left !bg-fill"
                loading={busy === t.task}
                disabled={!!busy || (t.need === "body" && !cur.body.trim()) || (t.need === "topic" && !topic.trim())}
                onClick={() => void run(t)}>{t.label}</Btn>
            ))}
          </div>
        </Card>
      </Group>

      {busy && (
        <Card className="mb-5 grid gap-2.5">
          <span className="text-[13px] text-muted">AI đang viết…</span>
          <Sk h={12} /><Sk h={12} w="80%" /><Sk h={12} w="60%" />
        </Card>
      )}

      {out && !busy && (
        <Group title="Kết quả">
          <Card className="grid gap-3">
            {full ? (
              <div className="grid gap-2.5 text-[14px] [overflow-wrap:anywhere]">
                {([
                  ["Từ khoá chính", full.keyword + " (" + full.intent + ")"], ["Đường dẫn", full.slug], ["Tiêu đề", full.title],
                  ["Tiêu đề trên Google", full.seo_title], ["Mô tả trên Google", full.seo_desc], ["Tóm tắt", full.excerpt], ["Thẻ gắn bài", full.tags.join(", ")],
                ] as [string, string][]).map(([k, v]) => (
                  <div key={k}><div className="text-[12px] text-muted">{k}</div><div>{v || "—"}</div></div>
                ))}
                {full.alts.length > 0 && <div><div className="text-[12px] text-muted">Mô tả ảnh ({full.alts.length})</div>{full.alts.map((a) => <div key={a.src}>• {a.alt}</div>)}</div>}
                {full.issues.length > 0 && <div><div className="text-[12px] text-muted">Góp ý</div>{full.issues.map((i, n) => <div key={n}>• {i}</div>)}</div>}
              </div>
            ) : <div className="max-h-80 overflow-y-auto [overflow-wrap:anywhere]"><Md text={out.text} /></div>}
            <div className="grid gap-2">
              {(out.task === "draft" || out.task === "rewrite") && <Btn kind="primary" icon={Check} onClick={() => { set({ body: out.text }); done("Đã thay nội dung"); goContent(); }}>Thay nội dung bài</Btn>}
              {(out.task === "draft" || out.task === "outline") && <Btn onClick={() => { set({ body: (cur.body + "\n\n" + out.text).trim() }); done("Đã thêm vào cuối bài"); goContent(); }}>Thêm vào cuối bài</Btn>}
              {out.task === "excerpt" && <Btn kind="primary" icon={Check} onClick={() => { set({ excerpt: out.text.trim() }); done("Đã dùng làm tóm tắt"); }}>Dùng làm tóm tắt</Btn>}
              {out.task === "author_note" && <Btn kind="primary" icon={Check} onClick={() => { set({ author_note: out.text.trim(), author_note_by: "ai" }); done("Đã điền cảm nhận tác giả"); }}>Dùng làm cảm nhận tác giả</Btn>}
              {full && <Btn kind="primary" icon={Check} onClick={() => applyFull(full)}>Dùng tất cả gợi ý</Btn>}
              {seo && <Btn kind="primary" icon={Check} onClick={() => { set({ seo_title: seo.title ?? cur.seo_title, seo_desc: seo.description ?? cur.seo_desc }); done("Đã điền cho Google"); }}>Dùng cho Google</Btn>}
              {out.task === "translate" && <Btn kind="primary" icon={Check} onClick={applyTranslate}>Đưa vào bản {LANG_NAMES[other]}</Btn>}
              <Btn icon={Copy} onClick={copy}>Sao chép</Btn>
            </div>
          </Card>
        </Group>
      )}
    </>
  );
}

