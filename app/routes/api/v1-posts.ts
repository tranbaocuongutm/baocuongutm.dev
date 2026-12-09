import type { Route } from "./+types/v1-posts";
import { apiPrincipal, requireScope } from "~/lib/auth.server";
import { all, audit, db } from "~/lib/db.server";
import { can } from "~/lib/perms";
import { guardApi, PostInput, upsertPost, getPostJson } from "~/lib/api-v1.server";

export async function loader({ request, context }: Route.LoaderArgs) {
  await guardApi(context);
  const sp = new URL(request.url).searchParams;
  const p = await apiPrincipal(context, request);
  const priv = !!p?.scopes.includes("content:read") && sp.get("status") !== "published";
  const lang = sp.get("lang") === "en" ? "en" : "vi";
  const limit = Math.min(100, Number(sp.get("limit")) || 20);
  const offset = Number(sp.get("offset")) || 0;
  const status = priv ? sp.get("status") : "published";
  const rows = await all(db(context),
    `SELECT p.id, p.type, p.status, p.published_at, p.updated_at, t.lang, t.slug, t.title, t.excerpt FROM posts p
     JOIN post_translations t ON t.post_id = p.id AND t.lang = ?
     WHERE 1=1 ${status ? "AND p.status = ?" : ""} ${priv ? "" : "AND p.published_at <= unixepoch()"}
     ORDER BY COALESCE(p.published_at, p.updated_at) DESC LIMIT ? OFFSET ?`, ...[lang, ...(status ? [status] : []), limit, offset]);
  return Response.json({ items: rows, limit, offset }, { headers: priv ? {} : { "Cache-Control": "public, max-age=60", "Access-Control-Allow-Origin": "*" } });
}

export async function action({ request, context }: Route.ActionArgs) {
  await guardApi(context);
  if (request.method !== "POST") return Response.json({ error: "method" }, { status: 405 });
  const p = await requireScope(context, request, "content:write");
  const parsed = PostInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "invalid", issues: parsed.error.issues }, { status: 400 });
  const id = await upsertPost(context, p.user.id, parsed.data, undefined, can(p.user.role, "posts.publish"));
  await audit(context, request, p.user.id, "post.create", "post", id, { via: p.via });
  return Response.json(await getPostJson(context, id, false), { status: 201 });
}
