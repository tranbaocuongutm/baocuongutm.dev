import { Link, useLoaderData, useRouteLoaderData } from "react-router";
import type { Route } from "./+types/home";
import { localePath, pick, resolveLang, t } from "~/lib/i18n";
import { getCollection } from "~/lib/posters.server";
import { listPublished, publishDue } from "~/lib/posts.server";
import { getSite } from "~/lib/site.server";
import { mediaUrl } from "~/lib/media.server";
import { PosterRail } from "~/components/site/Poster";
import { SocialIcon } from "~/components/site/Social";
import { ContactForm } from "~/components/site/ContactForm";
import { RoughBox, RoughMark } from "~/components/rough/rough";
import { seo } from "~/lib/seo";
import { cfContext } from "~/lib/context";
import type { loader as rootLoader } from "~/root";

export async function loader({ params, context }: Route.LoaderArgs) {
  const lang = resolveLang(params.lang);
  const { modules, site } = await getSite(context);
  context.get(cfContext).ctx.waitUntil(publishDue(context));
  const [featured, posts] = await Promise.all([
    modules.posters?.enabled ? getCollection(context, { featured: true }) : null,
    modules.blog?.enabled ? listPublished(context, lang, 4) : [],
  ]);
  return { lang, featured, posts: posts.map((p) => ({ ...p, cover: mediaUrl(p.cover_key) })), contact: !!modules.contact?.enabled, name: site.name, bio: pick(site.bio, lang) };
}

export const meta: Route.MetaFunction = ({ loaderData }) => {
  if (!loaderData) return [];
  const { lang, name, bio } = loaderData;
  return seo({
    title: `${name} — baocuongutm`, description: bio.replace(/\*\*/g, ""), lang, path: "/",
    jsonLd: { "@context": "https://schema.org", "@type": "Person", name, alternateName: "baocuongutm", url: "https://baocuongutm.dev/", jobTitle: "Software developer" },
  });
};

function Bold({ text }: { text: string }) {
  return <>{text.split("**").map((s, i) => (i % 2 ? <b key={i} className="text-ink font-extrabold">{s}</b> : s))}</>;
}

export default function Home() {
  const { lang, featured, posts, contact, bio } = useLoaderData<typeof loader>();
  const root = useRouteLoaderData<typeof rootLoader>("root")!;
  const { site } = root;
  const fmt = new Intl.DateTimeFormat(lang === "vi" ? "vi-VN" : "en-US", { dateStyle: "medium" });
  return (
    <>
      <header className="text-center px-4 pt-8 pb-2">
        <div className="mx-auto mb-4 grid place-items-center w-[104px] h-[104px] rounded-[30px] relative text-white text-[40px] font-extrabold border-[3px] border-ink"
          style={{ background: "conic-gradient(from 210deg,#ff6a3d,#7b5cff,#18c3a4,#ff6a3d)", boxShadow: "5px 5px 0 var(--ink)" }}>
          {site.name.split(" ").slice(-2).map((w) => w[0]).join("")}
          <span className="absolute -right-2 -bottom-2 w-7 h-7 rounded-full bg-bg border-[3px] border-ink grid place-items-center" title="Online">
            <span className="w-[11px] h-[11px] rounded-full bg-green-500" />
          </span>
        </div>
        <h1 className="text-[32px] font-extrabold tracking-tight leading-tight"><RoughMark seed="name">{site.name}</RoughMark></h1>
        <div className="text-sm text-muted font-semibold">@{site.handle}</div>
        <p className="text-muted text-[17px] font-semibold mx-auto mt-3 max-w-[460px] text-pretty"><Bold text={bio} /></p>
        <div className="flex flex-wrap gap-2 justify-center mt-4">
          {(site.chips[lang] ?? site.chips.vi ?? []).map((c) => (
            <span key={c} className="text-sm font-bold px-3 pt-1 pb-0.5 rounded-full border-2 border-ink bg-paper">{c}</span>
          ))}
        </div>
        <nav className="flex gap-2.5 justify-center mt-5" aria-label="Social">
          {site.socials.map((s) => (
            <a key={s.url} href={s.url} target="_blank" rel="noopener" aria-label={s.kind}
              className="w-11 h-11 rounded-[14px] grid place-items-center bg-paper border-2 border-ink transition hover:-translate-x-0.5 hover:-translate-y-0.5"
              style={{ boxShadow: "3px 3px 0 var(--ink)" }}><SocialIcon kind={s.kind} /></a>
          ))}
        </nav>
      </header>

      {featured && featured.posters.length > 0 && (
        <div className="mx-auto w-full max-w-[1100px]">
          <PosterRail posters={featured.posters} lang={lang} label={pick(featured.collection.title, lang)}
            labels={{ prev: t(lang, "poster.prev"), next: t(lang, "poster.next"), swipe: t(lang, "home.swipe") }}>
            <h2 className="px-6 mt-10 text-[13px] font-extrabold tracking-[.14em] uppercase text-muted">
              {t(lang, "home.doing")}: {pick(featured.collection.title, lang)}
              {featured.collection.link_url && <> · <a className="underline" href={featured.collection.link_url} target="_blank" rel="noopener">{pick(featured.collection.link_label, lang) || t(lang, "home.try")}</a></>}
            </h2>
          </PosterRail>
        </div>
      )}

      {posts.length > 0 && (
        <section className="mx-auto max-w-[1100px] px-6 mt-14">
          <h2 className="text-[13px] font-extrabold tracking-[.14em] uppercase text-muted mb-4">{t(lang, "home.latest")}</h2>
          <div className="grid gap-5 sm:grid-cols-2">
            {posts.map((p) => (
              <Link key={p.post_id} to={localePath(lang, `/blog/${p.slug}`)} className="block group">
                <RoughBox seed={p.post_id} className="p-5 h-full" fill="var(--paper)" opts={{ fillStyle: "solid" }}>
                  {p.cover && <img src={p.cover} alt="" className="w-full aspect-[16/9] object-cover rounded-xl mb-3" loading="lazy" />}
                  <div className="text-xs font-bold text-muted">{fmt.format(p.published_at * 1000)}</div>
                  <h3 className="text-xl font-extrabold leading-snug group-hover:underline">{p.title}</h3>
                  {p.excerpt && <p className="text-muted font-medium mt-1 line-clamp-2">{p.excerpt}</p>}
                </RoughBox>
              </Link>
            ))}
          </div>
          <p className="mt-5"><Link className="font-bold underline" to={localePath(lang, "/blog")}>{t(lang, "home.allPosts")} →</Link></p>
        </section>
      )}

      {contact && <section id="contact" className="px-5 mt-16"><ContactForm lang={lang} /></section>}
    </>
  );
}
