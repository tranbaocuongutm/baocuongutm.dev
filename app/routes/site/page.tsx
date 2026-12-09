// Trang tĩnh (type = page), ví dụ /p/gioi-thieu
import { useLoaderData } from "react-router";
import type { Route } from "./+types/page";
import { resolveLang } from "~/lib/i18n";
import { getPublishedBySlug } from "~/lib/posts.server";
import { renderMarkdown } from "~/lib/markdown";
import { seo } from "~/lib/seo";

export async function loader({ params, context }: Route.LoaderArgs) {
  const lang = resolveLang(params.lang);
  const found = await getPublishedBySlug(context, lang, params.slug);
  if (!found) throw new Response("Not found", { status: 404 });
  return { lang, title: found.post.title, desc: found.post.seo_desc ?? found.post.excerpt, slug: found.post.slug, html: renderMarkdown(found.post.body) };
}
export const meta: Route.MetaFunction = ({ loaderData: d }) => d ? seo({ title: d.title, description: d.desc ?? undefined, lang: d.lang, path: `/p/${d.slug}` }) : [];
export default function Page() {
  const d = useLoaderData<typeof loader>();
  return (
    <article className="mx-auto max-w-[720px] px-3.5 sm:px-5 py-14 sm:py-20">
      <h1 className="mb-5 sm:mb-8 text-4xl font-semibold tracking-tight sm:text-5xl">{d.title}</h1>
      <div className="prose-cms" dangerouslySetInnerHTML={{ __html: d.html }} />
    </article>
  );
}
