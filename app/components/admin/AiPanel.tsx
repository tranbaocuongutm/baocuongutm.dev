import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "~/lib/api-client";
import type { AiTask } from "~/lib/ai.server";
import { Icon } from "~/components/admin/icons";

export function useAi() {
  return useMutation({
    mutationFn: ({ task, input }: { task: AiTask; input: Record<string, string> }) =>
      api<{ text: string; data: unknown }>(`/api/ai/${task}`, { method: "POST", json: input }),
  });
}

type Ctx = { lang: string; title: string; body: string };
type Apply = { body?: string; append?: string; excerpt?: string; seoTitle?: string; seoDesc?: string; title?: string; translate?: { title: string; body: string } };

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
    { task: "excerpt", label: "Tóm tắt (excerpt)", input: () => ({ text: ctx.body }), need: "body" },
    { task: "seo", label: "Tiêu đề & mô tả SEO", input: () => ({ text: `${ctx.title}\n\n${ctx.body}` }), need: "body" },
    { task: "translate", label: `Dịch sang ${other.toUpperCase()}`, input: () => ({ to: other, title: ctx.title, text: ctx.body }), need: "body" },
  ];
  const seo = out?.task === "seo" ? (out.data as { title?: string; description?: string } | null) : null;
  return (
    <div className="card p-3 sm:p-4 grid gap-3">
      <h3 className="font-semibold flex items-center gap-1.5"><Icon name="ai" size={16} className="text-accent" /> Trợ lý AI <span className="text-xs text-muted font-bold">Workers AI</span></h3>
      <textarea className="input !min-h-16 text-sm" placeholder="Chủ đề / ghi chú cho AI…" value={topic} onChange={(e) => setTopic(e.target.value)} />
      <div className="flex flex-wrap gap-1.5">
        {tools.map((t) => (
          <button key={t.task} type="button" className="btn btn-sm" disabled={ai.isPending || (t.need === "body" && !ctx.body.trim()) || (t.need === "topic" && !topic.trim())}
            onClick={() => run(t.task, t.input())}>{t.label}</button>
        ))}
      </div>
      {ai.isPending && <p className="text-sm font-medium text-muted animate-pulse">AI đang viết…</p>}
      {ai.error && <p className="text-sm font-bold text-danger">{ai.error.message}</p>}
      {out && !ai.isPending && (
        <div className="grid gap-2">
          <pre className="whitespace-pre-wrap text-sm bg-bg rounded-xl p-3 max-h-72 overflow-auto font-sans">{out.text}</pre>
          <div className="flex flex-wrap gap-1.5">
            {(out.task === "draft" || out.task === "rewrite") && <button type="button" className="btn btn-sm btn-primary" onClick={() => onApply({ body: out.text })}>Thay nội dung</button>}
            {(out.task === "draft" || out.task === "outline") && <button type="button" className="btn btn-sm" onClick={() => onApply({ append: out.text })}>Chèn cuối bài</button>}
            {out.task === "excerpt" && <button type="button" className="btn btn-sm btn-primary" onClick={() => onApply({ excerpt: out.text })}>Dùng làm excerpt</button>}
            {seo && <button type="button" className="btn btn-sm btn-primary" onClick={() => onApply({ seoTitle: seo.title, seoDesc: seo.description })}>Dùng cho SEO</button>}
            {out.task === "translate" && (
              <button type="button" className="btn btn-sm btn-primary" onClick={() => {
                const [first, ...rest] = out.text.split("\n");
                onApply({ translate: { title: first.replace(/^#+\s*|^TIÊU ĐỀ:\s*|^TITLE:\s*/i, "").trim(), body: rest.join("\n").trim() } });
              }}>Đưa vào bản {other.toUpperCase()}</button>
            )}
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => navigator.clipboard.writeText(out.text)}>Sao chép</button>
          </div>
        </div>
      )}
    </div>
  );
}
