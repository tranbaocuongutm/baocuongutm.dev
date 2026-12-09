import type { Route } from "./+types/v1-post";
import { apiPrincipal, requireScope } from "~/lib/auth.server";
import { audit, db, one, run } from "~/lib/db.server";
import { can } from "~/lib/perms";
import { guardApi, PostInput, upsertPost, getPostJson } from "~/lib/api-v1.server";

export async function loader({ request, params, context }: Route.LoaderArgs) {
  await guardApi(context);
  const p = await apiPrincipal(context, request);
  const post = await getPostJson(context, params.id, !p?.scopes.includes("content:read"));
  return post ? Response.json(post) : Response.json({ error: "not found" }, { status: 404 });
}

export async function action({ request, params, context }: Route.ActionArgs) {
  await guardApi(context);
  const p = await requireScope(context, request, "content:write");
  const existing = await one<{ author_id: string | null }>(db(context), "SELECT author_id FROM posts WHERE id = ?", params.id);
  if (!existing) return Response.json({ error: "not found" }, { status: 404 });
  if (!can(p.user.role, "posts.write") && existing.author_id !== p.user.id) return Response.json({ error: "forbidden" }, { status: 403 });
  if (request.method === "DELETE") {
    if (!can(p.user.role, "posts.delete")) return Response.json({ error: "forbidden" }, { status: 403 });
    await run(db(context), "DELETE FROM posts WHERE id = ?", params.id);
    await audit(context, request, p.user.id, "post.delete", "post", params.id, { via: p.via });
    return Response.json({ ok: true });
  }
  if (request.method !== "PATCH" && request.method !== "PUT") return Response.json({ error: "method" }, { status: 405 });
  const parsed = PostInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "invalid", issues: parsed.error.issues }, { status: 400 });
  await upsertPost(context, p.user.id, parsed.data, params.id, can(p.user.role, "posts.publish"));
  await audit(context, request, p.user.id, "post.update", "post", params.id, { via: p.via });
  return Response.json(await getPostJson(context, params.id, false));
}
