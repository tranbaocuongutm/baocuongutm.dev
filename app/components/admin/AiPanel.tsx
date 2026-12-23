import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "~/lib/api-client";
import type { AiTask as OneShot, SeoSuggestion } from "~/lib/ai.server";

type AiTask = OneShot | "draft";
import { Icon } from "~/components/admin/icons";

export function useAi() {
  return useMutation({
    mutationFn: ({ task, input }: { task: AiTask; input: Record<string, string> }) =>
      api<{ text: string; data: unknown }>(`/api/ai/${task}`, { method: "POST", json: input }),
  });
}

type Ctx = { lang: string; title: string; body: string; postId?: string; slug?: string; seoTitle?: string; seoDesc?: string; excerpt?: string; tags?: string };
type Apply = { seoFull?: SeoSuggestion; body?: string; append?: string; excerpt?: string; seoTitle?: string; seoDesc?: string; title?: string; translate?: { title: string; body: string } };

/** Bảng trợ lý AI cạnh trình soạn bài */
export function AiPanel({ ctx, onApply }: { ctx: Ctx; onApply: (a: Apply) => void }) {
  const ai = useAi();
  const [topic, setTopic] = useState("");
  const [out, setOut] = useState<{ task: AiTask; text: string; data: unknown } | null>(null);
  const run = async (task: AiTask, input: Record<string, string>) => {
    const r = await ai.mutateAsync({ task, input: { lang: ctx.lang, ...input } });
    setOut({ task, ...r });
  };
  const other = ctx.lang === "vi" ? "en" : "vi";
  const tools: { task: AiTask; label: string; input: () => Record<string, string>; need?: "body" | "topic" }[] = [
    { task: "draft", label: "Viết nháp từ chủ đề", input: () => ({ topic }), need: "topic" },
    { task: "outline", label: "Lập dàn ý", input: () => ({ topic: topic || ctx.title }) },
    { task: "rewrite", label: "Viết lại cho mượt", input: () => ({ text: ctx.body }), need: "body" },
    { task: "excerpt", label: "Viết đoạn tóm tắt", input: () => ({ text: ctx.body }), need: "body" },
    { task: "seo_full", label: "Tối ưu hiển thị trên Google (đủ bộ)", need: "body", input: () => ({
      postId: ctx.postId ?? "", title: ctx.title, text: ctx.body,
      current: [ctx.slug && `slug: ${ctx.slug}`, ctx.seoTitle && `seo_title: ${ctx.seoTitle}`, ctx.seoDesc && `seo_desc: ${ctx.seoDesc}`, ctx.excerpt && `excerpt: ${ctx.excerpt}`, ctx.tags && `tags: ${ctx.tags}`].filter(Boolean).join("\n"),
    }) },
    { task: "seo", label: "Gợi ý tiêu đề và mô tả Google", input: () => ({ text: `${ctx.title}\n\n${ctx.body}` }), need: "body" },
    { task: "translate", label: `Dịch sang ${other.toUpperCase()}`, input: () => ({ to: other, title: ctx.title, text: ctx.body }), need: "body" },
  ];
  const full = out?.task === "seo_full" ? (out.data as SeoSuggestion | null) : null;
  const seo = out?.task === "seo" ? (out.data as { title?: string; description?: string } | null) : null;
  return (
    <div className="card p-3 sm:p-4 grid gap-3">
      <h3 className="font-semibold flex items-center gap-1.5"><Icon name="ai" size={16} className="text-accent" /> Trợ lý AI</h3>
      <label className="field">Bạn muốn viết về gì? <span className="font-normal text-muted">(không bắt buộc)</span>
        <textarea className="input !min-h-16 text-sm" placeholder="Ví dụ: cách chọn máy lạnh cho phòng nhỏ" value={topic} onChange={(e) => setTopic(e.target.value)} />
      </label>
      <div className="grid gap-1.5 sm:flex sm:flex-wrap">
        {tools.map((t) => (
          <button key={t.task} type="button" className="btn min-h-11 justify-start text-left" disabled={ai.isPending || (t.need === "body" && !ctx.body.trim()) || (t.need === "topic" && !topic.trim())}
            onClick={() => run(t.task, t.input())}>{t.label}</button>
        ))}
      </div>
      {ai.isPending && <p className="text-sm font-medium text-muted animate-pulse">AI đang viết…</p>}
      {ai.error && <p className="text-sm font-bold text-danger">{ai.error.message}</p>}
      {out && !ai.isPending && (
        <div className="grid gap-2">
          {full ? <SeoFullView s={full} /> : <pre className="whitespace-pre-wrap text-sm bg-bg rounded-xl p-3 max-h-72 overflow-auto font-sans">{out.text}</pre>}
          <div className="flex flex-wrap gap-1.5">
            {(out.task === "draft" || out.task === "rewrite") && <button type="button" className="btn min-h-11 btn-primary" onClick={() => onApply({ body: out.text })}>Thay nội dung bài</button>}
            {(out.task === "draft" || out.task === "outline") && <button type="button" className="btn min-h-11" onClick={() => onApply({ append: out.text })}>Thêm vào cuối bài</button>}
            {out.task === "excerpt" && <button type="button" className="btn min-h-11 btn-primary" onClick={() => onApply({ excerpt: out.text })}>Dùng làm tóm tắt</button>}
            {full && <button type="button" className="btn min-h-11 btn-primary" onClick={() => onApply({ seoFull: full })}>Dùng tất cả gợi ý</button>}
            {seo && <button type="button" className="btn min-h-11 btn-primary" onClick={() => onApply({ seoTitle: seo.title, seoDesc: seo.description })}>Dùng gợi ý này</button>}
            {out.task === "translate" && (
              <button type="button" className="btn min-h-11 btn-primary" onClick={() => {
                const [first, ...rest] = out.text.split("\n");
                onApply({ translate: { title: first.replace(/^#+\s*|^TIÊU ĐỀ:\s*|^TITLE:\s*/i, "").trim(), body: rest.join("\n").trim() } });
              }}>Đưa vào bản {other.toUpperCase()}</button>
            )}
            <button type="button" className="btn min-h-11 btn-ghost" onClick={() => navigator.clipboard.writeText(out.text)}>Sao chép</button>
          </div>
        </div>
      )}
    </div>
  );
}

function SeoFullView({ s }: { s: SeoSuggestion }) {
  const row = (k: string, v: string, max?: number) => (
    <div className="grid gap-0.5"><span className="text-xs font-semibold text-muted">{k}{max ? ` · ${v.length}/${max}` : ""}</span><span className="text-sm break-words">{v || "—"}</span></div>
  );
  return (
    <div className="grid gap-2 rounded-xl bg-bg p-3 text-sm max-h-96 overflow-auto">
      {row("Từ khoá chính", s.keyword)}
      {row("Đường dẫn", s.slug)}
      {row("Tiêu đề bài", s.title, 70)}
      {row("Tiêu đề trên Google", s.seo_title, 60)}
      {row("Mô tả trên Google", s.seo_desc, 160)}
      {row("Tóm tắt", s.excerpt, 200)}
      {row("Từ khoá gắn bài", s.tags.join(", "))}
      {s.alts.length > 0 && <div className="grid gap-0.5"><span className="text-xs font-semibold text-muted">Mô tả ảnh ({s.alts.length})</span>{s.alts.map((a) => <span key={a.src} className="text-sm">• {a.alt}</span>)}</div>}
      {s.issues.length > 0 && <div className="grid gap-0.5"><span className="text-xs font-semibold text-muted">Góp ý</span>{s.issues.map((i, n) => <span key={n} className="text-sm">• {i}</span>)}</div>}
    </div>
  );
}
