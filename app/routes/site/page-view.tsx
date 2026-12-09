// Mọi trang con dựng bằng khối: /gioi-thieu, /gioi-thieu/doi-ngu, /en/about…
import { Link, useLoaderData } from "react-router";
import type { Route } from "./+types/page-view";
import { DEFAULT_LANG, isLang, localePath } from "~/lib/i18n";
import { loadPublicPage } from "~/lib/page-route.server";
import { PageBlocks } from "~/blocks/render";
import { seo } from "~/lib/seo";
import { ArrowLeft } from "lucide-react";

export async function loader({ params, context }: Route.LoaderArgs) {
  const segs = (params["*"] ?? "").split("/").filter(Boolean);
  const lang = isLang(segs[0]) && segs[0] !== DEFAULT_LANG ? segs.shift()! : DEFAULT_LANG;
  if (segs[0] === DEFAULT_LANG) throw new Response(null, { status: 301, headers: { Location: "/" + segs.slice(1).join("/") } });
  return loadPublicPage(context, lang as "vi" | "en", "/" + segs.join("/"));
}

export const meta: Route.MetaFunction = ({ loaderData: d }) => {
  if (!d) return [];
  const faq = d.blocks.filter((b) => b.type === "faq").flatMap((b) => (b.data.items as unknown as { q: Record<string, string>; a: Record<string, string> }[] | undefined) ?? []);
  return seo({
    title: d.seoTitle || `${d.title} — Trần Bảo Cường`, description: d.seoDesc || undefined, lang: d.lang, path: d.path,
    jsonLd: faq.length ? { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faq.map((f) => ({ "@type": "Question", name: f.q[d.lang] || f.q.vi, acceptedAnswer: { "@type": "Answer", text: f.a[d.lang] || f.a.vi } })) } : undefined,
  });
};

export default function PageView() {
  const d = useLoaderData<typeof loader>();
  const startsWithHeading = d.blocks[0]?.type === "heading" || d.blocks[0]?.type === "profile";
  return (
    <div className="pt-10 sm:pt-14">
      <div className="mx-auto max-w-[1100px] px-5 sm:px-6">
        {d.parent && <Link to={localePath(d.lang, d.parent.path)} className="text-sm font-medium text-muted hover:text-ink inline-flex items-center gap-1"><ArrowLeft size={15} aria-hidden />{d.parent.title}</Link>}
        {!startsWithHeading && <h1 className="mt-3 text-4xl font-semibold tracking-tight text-balance sm:text-5xl">{d.title}</h1>}
      </div>
      <PageBlocks blocks={d.blocks} lang={d.lang} />
    </div>
  );
}
