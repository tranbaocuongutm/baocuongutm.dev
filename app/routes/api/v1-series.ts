import type { Route } from "./+types/v1-series";
import { apiPrincipal, requireScope } from "~/lib/auth.server";
import { guardApi } from "~/lib/api-v1.server";
import { audit, db, one } from "~/lib/db.server";
import { can } from "~/lib/perms";
import { listSeries, saveSeries, SeriesInput } from "~/lib/science.server";

export async function loader({ request, context }: Route.LoaderArgs) {
  await guardApi(context);
  const priv = !!(await apiPrincipal(context, request))?.scopes.includes("content:read");
  return Response.json({ items: await listSeries(context, { drafts: priv }) });
}
/** Tạo đặc san; trùng slug thì cập nhật */
export async function action({ request, context }: Route.ActionArgs) {
  await guardApi(context);
  if (request.method !== "POST") return Response.json({ error: "method" }, { status: 405 });
  const p = await requireScope(context, request, "content:write");
  if (!can(p.user.role, "posts.publish")) return Response.json({ error: "forbidden" }, { status: 403 });
  const v = SeriesInput.safeParse(await request.json().catch(() => null));
  if (!v.success) return Response.json({ error: "invalid", issues: v.error.issues }, { status: 400 });
  const old = v.data.slug ? await one<{ id: string }>(db(context), "SELECT id FROM series WHERE slug = ?", v.data.slug) : null;
  const id = await saveSeries(context, v.data, old?.id);
  await audit(context, request, p.user.id, old ? "series.update" : "series.create", "series", id, { via: p.via });
  return Response.json((await listSeries(context, { drafts: true })).find((s) => s.id === id), { status: old ? 200 : 201 });
}
