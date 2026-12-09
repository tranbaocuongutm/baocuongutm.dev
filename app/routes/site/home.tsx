import { useLoaderData, useRouteLoaderData } from "react-router";
import type { Route } from "./+types/home";
import { isLang, resolveLang } from "~/lib/i18n";
import PageView, { meta as pageMeta } from "./page-view";
import { loadPublicPage } from "~/lib/page-route.server";
import { PageBlocks } from "~/blocks/render";
import { seo } from "~/lib/seo";
import type { loader as rootLoader } from "~/root";

export async function loader({ params, context }: Route.LoaderArgs) {
  // /gioi-thieu cũng khớp mẫu ":lang?" → coi là trang con cấp 1 tiếng Việt
  if (params.lang && params.lang !== "vi" && !isLang(params.lang)) return loadPublicPage(context, "vi", `/${params.lang}`);
  return loadPublicPage(context, resolveLang(params.lang), "/");
}

export const meta: Route.MetaFunction = (args) => {
  const { loaderData: d, matches } = args;
  if (!d) return [];
  if (!d.isHome) return pageMeta(args as never);
  const root = matches.find((m) => m?.id === "root")?.loaderData as { site: { name: string; bio: Record<string, string> } } | undefined;
  const name = root?.site.name ?? "Trần Bảo Cường";
  return seo({
    title: d.seoTitle || `${name} — baocuongutm`, description: d.seoDesc || (root?.site.bio[d.lang] ?? "").replace(/\*\*/g, ""), lang: d.lang, path: "/",
    jsonLd: { "@context": "https://schema.org", "@type": "Person", name, alternateName: "baocuongutm", url: "https://baocuongutm.dev/", jobTitle: "Software developer" },
  });
};

export default function Home() {
  const d = useLoaderData<typeof loader>();
  useRouteLoaderData<typeof rootLoader>("root");
  if (!d.isHome) return <PageView />;
  return <div className="pt-6 sm:pt-10"><PageBlocks blocks={d.blocks} lang={d.lang} /></div>;
}
