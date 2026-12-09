import { useLoaderData, useRouteLoaderData } from "react-router";
import type { Route } from "./+types/home";
import { isLang, resolveLang } from "~/lib/i18n";
import PageView, { meta as pageMeta } from "./page-view";
import { loadPublicPage } from "~/lib/page-route.server";
import { PageBlocks } from "~/blocks/render";
import { seo } from "~/lib/seo";
import type { loader as rootLoader } from "~/root";
import { personLd, websiteLd } from "~/lib/seo";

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
    type: "profile",
    jsonLd: [
      { ...personLd(name, ((root as { site: { socials?: { url: string }[] } } | undefined)?.site.socials ?? []).map((s) => s.url)), alternateName: "baocuongutm", jobTitle: d.lang === "vi" ? "Nhà phát triển phần mềm & game, chủ quán True Cafe" : "Software & game developer, owner of True Cafe", description: (root?.site.bio[d.lang] ?? "").replace(/\*\*/g, "") },
      { ...websiteLd(d.lang), potentialAction: undefined },
      { "@type": "ProfilePage", "@id": "https://baocuongutm.dev/#profile", url: "https://baocuongutm.dev/", mainEntity: { "@id": "https://baocuongutm.dev/#person" }, inLanguage: d.lang },
    ],
  });
};

export default function Home() {
  const d = useLoaderData<typeof loader>();
  useRouteLoaderData<typeof rootLoader>("root");
  if (!d.isHome) return <PageView />;
  return <div className="pt-6 sm:pt-10"><PageBlocks blocks={d.blocks} lang={d.lang} /></div>;
}
