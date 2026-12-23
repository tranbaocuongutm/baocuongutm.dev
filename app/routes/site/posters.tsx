import { useLoaderData } from "react-router";
import type { Route } from "./+types/posters";
import { pick, resolveLang, t } from "~/lib/i18n";
import { getCollection } from "~/lib/posters.server";
import { requireModule } from "~/lib/site.server";
import { PosterRail } from "~/components/site/Poster";
import { seo } from "~/lib/seo";

export async function loader({ params, context }: Route.LoaderArgs) {
  const lang = resolveLang(params.lang);
  await requireModule(context, "posters");
  const c = await getCollection(context, { slug: params.slug });
  if (!c) throw new Response("Not found", { status: 404 });
  return { lang, ...c, raw: undefined };
}
export const meta: Route.MetaFunction = ({ loaderData: d }) => d ? seo({ title: pick(d.collection.title, d.lang), description: d.lang === "vi"
  ? `Bộ poster ${pick(d.collection.title, d.lang)}: ${d.posters.length} hình do Trần Bảo Cường thiết kế, vuốt ngang để xem từng tấm ở cỡ lớn.`
  : `${pick(d.collection.title, d.lang)} poster collection: ${d.posters.length} artworks designed by Trần Bảo Cường. Swipe to view each one full size.`, lang: d.lang, path: `/posters/${d.collection.slug}` }) : [];
export default function Posters() {
  const { lang, collection, posters } = useLoaderData<typeof loader>();
  return (
    <div className="mx-auto w-full max-w-[1100px] pt-6 sm:pt-10">
      <PosterRail posters={posters} lang={lang} label={pick(collection.title, lang)}
        labels={{ prev: t(lang, "poster.prev"), next: t(lang, "poster.next"), swipe: t(lang, "home.swipe") }}>
        <h1 className="px-4 sm:px-6 text-3xl font-semibold tracking-tight sm:text-4xl">{pick(collection.title, lang)}</h1>
      </PosterRail>
    </div>
  );
}
