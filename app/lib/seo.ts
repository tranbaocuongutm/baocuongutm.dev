import { isoVN } from "./time";
// SEO + AI-SEO: thẻ meta đầy đủ cho Google/Bing/Cốc Cốc/Yandex/Naver và cho trình thu thập AI
// (GPTBot, ClaudeBot, PerplexityBot…). JSON-LD gộp thành @graph.
import { LANGS, localePath, type Lang } from "./i18n";
import { BRAND } from "~/lib/brand";
export const SITE = "https://baocuongutm.dev";
export const SITE_NAME = "baocuongutm";
export const abs = (u: string) => (u.startsWith("http") ? u : SITE + u);

export function seo(o: {
  title: string; description?: string; lang: Lang; path: string; image?: string; imageAlt?: string; type?: "website" | "article" | "profile";
  alternates?: Partial<Record<Lang, string>>; jsonLd?: unknown | unknown[]; noindex?: boolean;
  article?: { published: number; modified: number; author?: string; section?: string | null; tags?: string[] };
}) {
  const url = SITE + localePath(o.lang, o.path);
  const alts = o.alternates ?? Object.fromEntries(LANGS.map((l) => [l, localePath(l, o.path)]));
  const img = abs(o.image ?? BRAND.og);
  const ld = o.jsonLd ? (Array.isArray(o.jsonLd) ? { "@context": "https://schema.org", "@graph": o.jsonLd } : o.jsonLd) : null;
  const a = o.article;
  return [
    { title: o.title },
    ...(o.description ? [{ name: "description", content: o.description }, { property: "og:description", content: o.description }, { name: "twitter:description", content: o.description }] : []),
    { name: "robots", content: o.noindex ? "noindex, follow" : "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1" },
    { tagName: "link", rel: "canonical", href: url },
    ...Object.entries(alts).map(([l, p]) => ({ tagName: "link", rel: "alternate", hrefLang: l, href: SITE + p })),
    ...(alts.vi ? [{ tagName: "link", rel: "alternate", hrefLang: "x-default", href: SITE + alts.vi }] : []),
    { tagName: "link", rel: "alternate", type: "application/rss+xml", title: "RSS", href: `${SITE}/rss.xml${o.lang === "vi" ? "" : `?lang=${o.lang}`}` },
    { property: "og:site_name", content: SITE_NAME },
    { property: "og:type", content: o.type ?? "website" },
    { property: "og:url", content: url },
    { property: "og:title", content: o.title },
    { property: "og:image", content: img },
    { property: "og:image:alt", content: o.imageAlt ?? o.title },
    { property: "og:locale", content: o.lang === "vi" ? "vi_VN" : "en_US" },
    ...Object.keys(alts).filter((l) => l !== o.lang).map((l) => ({ property: "og:locale:alternate", content: l === "vi" ? "vi_VN" : "en_US" })),
    ...(a ? [
      { property: "article:published_time", content: isoVN(a.published) },
      { property: "article:modified_time", content: isoVN(a.modified) },
      { property: "article:author", content: a.author ?? "Trần Bảo Cường" },
      ...(a.section ? [{ property: "article:section", content: a.section }] : []),
      ...(a.tags ?? []).map((t) => ({ property: "article:tag", content: t })),
    ] : []),
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:title", content: o.title },
    { name: "twitter:image", content: img },
    ...(ld ? [{ "script:ld+json": ld }] : []),
  ];
}

/** Người viết — thực thể chính của trang (E-E-A-T) */
export const personLd = (name: string, sameAs: string[] = []) => ({
  "@type": "Person", "@id": `${SITE}/#person`, name, url: SITE, sameAs,
  image: { "@type": "ImageObject", url: `${SITE}${BRAND.avatarPng}`, width: 256, height: 256 },
  knowsAbout: ["Phát triển game", "Đồ hoạ máy tính", "Pixel art", "Ứng dụng web", "Kinh doanh cà phê", "Vận hành quán cà phê"],
});
export const websiteLd = (lang: Lang) => ({
  "@type": "WebSite", "@id": `${SITE}/#website`, url: SITE, name: SITE_NAME, inLanguage: lang, publisher: { "@id": `${SITE}/#person` },
  image: { "@type": "ImageObject", url: `${SITE}${BRAND.logoPng}`, width: 512, height: 512 },
});
export const breadcrumbLd = (items: { name: string; path: string }[]) => ({
  "@type": "BreadcrumbList",
  itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, item: abs(it.path) })),
});
