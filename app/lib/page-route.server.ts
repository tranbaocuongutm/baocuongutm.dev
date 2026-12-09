// Dùng chung cho route trang chủ và route trang con
import type { RouterContextProvider } from "react-router";
import { pick, type Lang } from "./i18n";
import { allPages, buildPaths, homePageId, publishedContent, resolveBlocks, type PageRow } from "./pages.server";
import { publishDue } from "./posts.server";
import { cfContext } from "./context";

export async function loadPublicPage(context: Readonly<RouterContextProvider>, lang: Lang, path: string) {
  context.get(cfContext).ctx.waitUntil(publishDue(context));
  const [pages, home] = await Promise.all([allPages(context), homePageId(context)]);
  const paths = buildPaths(pages, home);
  const clean = "/" + path.replace(/^\/+|\/+$/g, "");
  const page = clean === "/" ? pages.find((p) => p.id === home) : pages.find((p) => paths.get(p.id) === clean && p.id !== home);
  if (!page) {
    // đường dẫn slug của trang chủ → về /
    const h = pages.find((p) => p.id === home);
    if (h && clean === `/${h.slug}`) throw new Response(null, { status: 301, headers: { Location: lang === "vi" ? "/" : `/${lang}` } });
    throw new Response("Not found", { status: 404 });
  }
  const content = await publishedContent(context, page as PageRow);
  if (!content) throw new Response("Not found", { status: 404 });
  const blocks = await resolveBlocks(context, content.blocks, lang, page.id);
  const parent = page.parent_id && page.parent_id !== home ? pages.find((p) => p.id === page.parent_id) : null;
  return {
    lang, path: paths.get(page.id)!, isHome: page.id === home,
    title: pick(content.title, lang), seoTitle: pick(content.seo?.title, lang), seoDesc: pick(content.seo?.description, lang),
    parent: parent ? { path: paths.get(parent.id)!, title: pick((await publishedContent(context, parent as PageRow))?.title, lang) } : null,
    blocks,
  };
}
