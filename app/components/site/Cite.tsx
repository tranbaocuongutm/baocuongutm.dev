// Trích dẫn báo cáo: câu trích dẫn và BibTeX, bấm để chép.
import { useState } from "react";
import type { Lang } from "~/lib/i18n";

export function Cite({ lang, author, title, url, year, date, slug }: { lang: Lang; author: string; title: string; url: string; year: string; date: string; slug: string }) {
  const vi = lang === "vi";
  const [done, setDone] = useState<string | null>(null);
  const text = `${author} (${year}). ${title}. baocuongutm.dev. ${url}`;
  const bib = `@misc{${slug.split("-").slice(0, 4).join("")}${year},\n  author = {{${author}}},\n  title = {${title}},\n  year = {${year}},\n  note = {${vi ? "Đăng ngày" : "Published"} ${date}},\n  url = {${url}}\n}`;
  const copy = async (k: string, v: string) => {
    try { await navigator.clipboard.writeText(v); setDone(k); } catch { setDone("err"); }
    setTimeout(() => setDone(null), 2000);
  };
  return (
    <section aria-labelledby="trich-dan" className="mt-10 border-t border-line pt-6">
      <h2 id="trich-dan" className="font-serif text-xl font-semibold">{vi ? "Trích dẫn báo cáo này" : "Cite this report"}</h2>
      <p className="mt-2 text-[15px] text-ink/85 [overflow-wrap:anywhere]">{text}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" className="btn btn-outline" onClick={() => copy("text", text)}>{vi ? "Chép trích dẫn" : "Copy citation"}</button>
        <button type="button" className="btn btn-outline" onClick={() => copy("bib", bib)}>{vi ? "Chép BibTeX" : "Copy BibTeX"}</button>
        <span role="status" className="text-sm text-muted">{done === "err" ? (vi ? "Trình duyệt không cho chép" : "Copy was blocked") : done ? (vi ? "Đã chép" : "Copied") : ""}</span>
      </div>
      <p className="mt-3 text-sm text-muted">{vi ? "Tài liệu do tác giả tự xuất bản, chưa qua bình duyệt." : "Self-published by the author. Not peer reviewed."}</p>
    </section>
  );
}
