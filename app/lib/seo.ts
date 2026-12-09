import { LANGS, localePath, type Lang } from "./i18n";
const SITE = "https://baocuongutm.dev";

export function seo(o: { title: string; description?: string; lang: Lang; path: string; image?: string; type?: string; alternates?: Partial<Record<Lang, string>>; jsonLd?: unknown }) {
  const url = SITE + localePath(o.lang, o.path);
  const alts = o.alternates ?? Object.fromEntries(LANGS.map((l) => [l, localePath(l, o.path)]));
  return [
    { title: o.title },
    ...(o.description ? [{ name: "description", content: o.description }, { property: "og:description", content: o.description }] : []),
    { tagName: "link", rel: "canonical", href: url },
    ...Object.entries(alts).map(([l, p]) => ({ tagName: "link", rel: "alternate", hrefLang: l, href: SITE + p })),
    { property: "og:type", content: o.type ?? "website" },
    { property: "og:url", content: url },
    { property: "og:title", content: o.title },
    { property: "og:image", content: o.image ? (o.image.startsWith("http") ? o.image : SITE + o.image) : `${SITE}/og.png` },
    { property: "og:locale", content: o.lang === "vi" ? "vi_VN" : "en_US" },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "theme-color", content: "#f4ead7" },
    ...(o.jsonLd ? [{ "script:ld+json": o.jsonLd }] : []),
  ];
}
