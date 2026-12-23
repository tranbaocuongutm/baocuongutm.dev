// /chuyen-nganh — mọi chuyên ngành
import { useLoaderData } from "react-router";
import type { Route } from "./+types/fields";
import { FieldIndex, SearchBox } from "~/components/site/Report";
import { resolveLang } from "~/lib/i18n";
import { fieldCounts, listReports } from "~/lib/reports.server";
import { seo } from "~/lib/seo";
import { requireModule } from "~/lib/site.server";

export async function loader({ params, context }: Route.LoaderArgs) {
  const lang = resolveLang(params.lang);
  await requireModule(context, "blog");
  return { lang, counts: fieldCounts(await listReports(context, lang)) };
}
export const meta: Route.MetaFunction = ({ loaderData: d }) => d ? seo({
  title: d.lang === "vi" ? "Chuyên ngành: game, đồ hoạ, kinh doanh cà phê — Trần Bảo Cường" : "Fields: games, graphics, coffee business — Trần Bảo Cường",
  description: d.lang === "vi" ? "Báo cáo thực hành xếp theo lĩnh vực và chuyên ngành: làm game, đồ hoạ game, phát hành, mở quán cà phê, giá vốn, menu và nguồn hàng." : "Practical reports by field: game development, graphics, publishing, opening a café, costing, menus and supply.",
  lang: d.lang, path: "/chuyen-nganh",
}) : [];
export default function Fields() {
  const { lang, counts } = useLoaderData<typeof loader>();
  return (
    <div className="mx-auto w-full max-w-[1100px] px-4 py-6 sm:px-6 sm:py-12">
      <h1 className="font-serif text-3xl font-semibold tracking-tight sm:text-4xl">{lang === "vi" ? "Chuyên ngành" : "Fields"}</h1>
      <div className="mt-5 mb-8 max-w-2xl sm:mb-12"><SearchBox lang={lang} /></div>
      <FieldIndex counts={counts} lang={lang} desc />
    </div>
  );
}
