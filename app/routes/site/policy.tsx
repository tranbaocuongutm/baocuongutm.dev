import { Link, useLoaderData } from "react-router";
import type { Route } from "./+types/policy";
import { localePath, resolveLang } from "~/lib/i18n";
import { renderMarkdown } from "~/lib/markdown";
import { seo } from "~/lib/seo";
import { POLICIES, POLICY_LIST } from "~/content/policies";

const fmt = (iso: string) => iso.split("-").reverse().join("/");

export async function loader({ params }: Route.LoaderArgs) {
  const lang = resolveLang(params.lang);
  const slug = params.slug;
  const p = Object.hasOwn(POLICIES, slug) ? POLICIES[slug] : undefined;
  if (!p) throw new Response("Not found", { status: 404 });
  const doc = p[lang];
  return { lang, slug, title: doc.title, summary: doc.summary, updated: p.updated, html: renderMarkdown(doc.body) };
}

export const meta: Route.MetaFunction = ({ loaderData: d }) => {
  if (!d) return [];
  return seo({ title: d.title, description: d.summary, lang: d.lang, path: `/chinh-sach/${d.slug}` });
};

export default function Policy() {
  const { lang, slug, title, summary, updated, html } = useLoaderData<typeof loader>();
  return (
    <article className="mx-auto max-w-[720px] px-4 py-5 sm:px-5 sm:py-20">
      <header className="mb-5 sm:mb-8">
        <h1 className="text-[28px] font-semibold leading-[1.15] tracking-tight text-balance sm:text-5xl">{title}</h1>
        <p className="mt-3 text-sm text-muted">
          {lang === "vi" ? "Cập nhật" : "Updated"}: <time className="tabular-nums" dateTime={updated}>{fmt(updated)}</time>
        </p>
      </header>
      <nav aria-label={lang === "vi" ? "Các chính sách" : "Policies"} className="-mx-4 mb-5 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:mb-8 sm:flex-wrap sm:overflow-visible sm:px-0">
        {POLICY_LIST.map((p) => (
          <Link key={p.slug} to={localePath(lang, `/chinh-sach/${p.slug}`)} aria-current={p.slug === slug ? "page" : undefined}
            className={`badge shrink-0 whitespace-nowrap px-3 py-1.5 text-sm ${p.slug === slug ? "border-accent text-accent" : "text-muted hover:text-ink"}`}>
            {p[lang]}
          </Link>
        ))}
      </nav>
      <p className="card mb-6 p-4 text-[15px] text-ink/85 sm:mb-10 sm:p-5">{summary}</p>
      <div className="prose-cms" dangerouslySetInnerHTML={{ __html: html }} />
    </article>
  );
}
