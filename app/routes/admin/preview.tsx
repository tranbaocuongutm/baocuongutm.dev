// Xem trước BẢN NHÁP của trang (hoặc một khối thư viện) trong khung của trình dựng. Cần đăng nhập.
import { redirect, useLoaderData } from "react-router";
import type { Route } from "./+types/preview";
import { getSessionUser } from "~/lib/auth.server";
import { can } from "~/lib/perms";
import { db, json, one } from "~/lib/db.server";
import { EMPTY_CONTENT, resolveBlocks, type PageContent } from "~/lib/pages.server";
import { isLang, pick } from "~/lib/i18n";
import { PageBlocks } from "~/blocks/render";
import type { Block } from "~/blocks/defs";

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const u = await getSessionUser(context, request);
  if (!u || !can(u.role, "pages.write")) throw redirect("/admin/login");
  const sp = new URL(request.url).searchParams;
  const lang = isLang(sp.get("lang")) ? (sp.get("lang") as "vi" | "en") : "vi";
  let blocks: Block[] = [];
  let title = "";
  if (params.id.startsWith("lb_")) {
    const l = await one<{ type: string; data: string; name: string }>(db(context), "SELECT type, data, name FROM library_blocks WHERE id = ?", params.id);
    if (!l) throw new Response("Not found", { status: 404 });
    blocks = [{ id: "preview", type: l.type, data: json(l.data, {}) }];
    title = l.name;
  } else {
    const p = await one<{ draft: string }>(db(context), "SELECT draft FROM pages WHERE id = ?", params.id);
    if (!p) throw new Response("Not found", { status: 404 });
    const c = json<PageContent>(p.draft, EMPTY_CONTENT);
    blocks = c.blocks;
    title = pick(c.title, lang);
  }
  return { lang, title, blocks: await resolveBlocks(context, blocks, lang, params.id) };
}

export const meta: Route.MetaFunction = ({ loaderData }) => [{ title: `Xem trước: ${loaderData?.title ?? ""}` }, { name: "robots", content: "noindex" }];

export default function Preview() {
  const d = useLoaderData<typeof loader>();
  return <div className="pt-3 sm:pt-4 min-h-dvh"><PageBlocks blocks={d.blocks} lang={d.lang} /></div>;
}
