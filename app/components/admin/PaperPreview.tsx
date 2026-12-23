// Xem trước bài có công thức/hình vẽ trong khu quản trị; chỉ tải bộ dựng khi mở xem trước.
import { useEffect, useState } from "react";
import type { Lang } from "~/lib/i18n";
import { renderMarkdown } from "~/lib/markdown";
import { FigureFit } from "~/components/site/FigureFit";
import { Molecules } from "~/components/site/Molecules";
export function PaperPreview({ body, lang, className = "" }: { body: string; lang: Lang; className?: string }) {
  const [html, setHtml] = useState(() => renderMarkdown(body));
  useEffect(() => { let off = false; void Promise.all([import("~/lib/paper"), import("katex/dist/katex.min.css")]).then(([m]) => { if (!off) setHtml(m.renderPaper(body, lang).html); }); return () => { off = true; }; }, [body, lang]);
  return <><div className={`prose-cms prose-report ${className}`} dangerouslySetInnerHTML={{ __html: html }} /><FigureFit dep={html} lang={lang} /><Molecules dep={html} /></>;
}
