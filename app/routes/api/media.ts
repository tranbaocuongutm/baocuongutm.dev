import type { Route } from "./+types/media";
import { requireScope } from "~/lib/auth.server";
import { all, audit, db, run, uid } from "~/lib/db.server";
import { ALLOWED_MIME, MAX_UPLOAD, mediaKey, mediaUrl } from "~/lib/media.server";
import { env } from "~/lib/db.server";

export async function loader({ request, context }: Route.LoaderArgs) {
  await requireScope(context, request, "media:write");
  const q = new URL(request.url).searchParams.get("q")?.trim();
  const rows = await all<{ id: string; key: string; filename: string; mime: string; size: number; alt: string | null; created_at: number }>(db(context),
    `SELECT id, key, filename, mime, size, alt, created_at FROM media ${q ? "WHERE filename LIKE ? OR alt LIKE ?" : ""} ORDER BY created_at DESC LIMIT 200`,
    ...(q ? [`%${q}%`, `%${q}%`] : []));
  return Response.json({ items: rows.map((r) => ({ ...r, url: mediaUrl(r.key) })) });
}

export async function action({ request, context }: Route.ActionArgs) {
  const p = await requireScope(context, request, "media:write");
  if (request.method === "DELETE") {
    const id = new URL(request.url).searchParams.get("id");
    const row = id ? await all<{ key: string }>(db(context), "SELECT key FROM media WHERE id = ?", id) : [];
    if (!row.length) return Response.json({ error: "not found" }, { status: 404 });
    await env(context).MEDIA.delete(row[0].key);
    await run(db(context), "DELETE FROM media WHERE id = ?", id);
    await audit(context, request, p.user.id, "media.delete", "media", id!);
    return Response.json({ ok: true });
  }
  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return Response.json({ error: "Thiếu tệp" }, { status: 400 });
  if (!ALLOWED_MIME.has(file.type)) return Response.json({ error: `Không hỗ trợ định dạng ${file.type || "này"}` }, { status: 415 });
  if (file.size > MAX_UPLOAD) return Response.json({ error: "Tệp vượt quá 25 MB" }, { status: 413 });
  const key = mediaKey(file.name);
  await env(context).MEDIA.put(key, file.stream(), { httpMetadata: { contentType: file.type, cacheControl: "public, max-age=31536000, immutable" } });
  const id = uid("m_");
  const alt = String(form.get("alt") ?? "").slice(0, 200) || null;
  await run(db(context), "INSERT INTO media (id, key, filename, mime, size, alt, uploaded_by) VALUES (?,?,?,?,?,?,?)", id, key, file.name.slice(0, 200), file.type, file.size, alt, p.user.id);
  await audit(context, request, p.user.id, "media.upload", "media", id, { key });
  return Response.json({ id, key, filename: file.name, mime: file.type, size: file.size, alt, url: mediaUrl(key), created_at: Math.floor(Date.now() / 1000) });
}
