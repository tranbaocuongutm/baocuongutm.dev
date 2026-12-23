import type { Route } from "./+types/media";
import { requireScope } from "~/lib/auth.server";
import { all, audit, db, one, run, uid } from "~/lib/db.server";
import { ALLOWED_MIME, MAX_UPLOAD, imageMeta, mediaKey, mediaUrl, titleFromFile } from "~/lib/media.server";
import { env } from "~/lib/db.server";
import { stampImage } from "~/lib/image-meta";
import { getSite, moduleOn } from "~/lib/site.server";
import { describeImage } from "~/lib/ai.server";

const HTTP_META = (contentType: string) => ({ contentType, cacheControl: "public, max-age=31536000, immutable" });

export async function loader({ request, context }: Route.LoaderArgs) {
  await requireScope(context, request, "media:write");
  const q = new URL(request.url).searchParams.get("q")?.trim();
  const rows = await all<{ id: string; key: string; filename: string; mime: string; size: number; alt: string | null; created_at: number }>(db(context),
    `SELECT id, key, filename, mime, size, alt, created_at FROM media ${q ? "WHERE filename LIKE ? OR alt LIKE ?" : ""} ORDER BY created_at DESC LIMIT 200`,
    ...(q ? [`%${q}%`, `%${q}%`] : []));
  return Response.json({ items: rows.map((r) => ({ ...r, url: mediaUrl(r.key) })) });
}

/** Khoá chưa dùng: thêm -2, -3… nếu trùng. Không dùng LIKE: D1 giới hạn mẫu 50 byte, tên ảnh dài sẽ lỗi. */
async function freeKey(context: Route.ActionArgs["context"], key: string) {
  const dot = key.lastIndexOf(".");
  const [stem, ext] = dot > key.lastIndexOf("/") ? [key.slice(0, dot), key.slice(dot)] : [key, ""];
  const taken = new Set((await all<{ key: string }>(db(context), "SELECT key FROM media WHERE key = ?1 OR substr(key, 1, length(?2)) = ?2", key, `${stem}-`)).map((r) => r.key));
  if (!taken.has(key)) return key;
  for (let n = 2; ; n++) if (!taken.has(`${stem}-${n}${ext}`)) return `${stem}-${n}${ext}`;
}

export async function action({ request, context }: Route.ActionArgs) {
  const p = await requireScope(context, request, "media:write");
  const author = (await getSite(context)).site.name || "Trần Bảo Cường";

  if (request.method === "DELETE") {
    const id = new URL(request.url).searchParams.get("id");
    const row = id ? await all<{ key: string }>(db(context), "SELECT key FROM media WHERE id = ?", id) : [];
    if (!row.length) return Response.json({ error: "not found" }, { status: 404 });
    await env(context).MEDIA.delete(row[0].key);
    await run(db(context), "DELETE FROM media WHERE id = ?", id);
    await audit(context, request, p.user.id, "media.delete", "media", id!);
    return Response.json({ ok: true });
  }

  // Sửa alt → ghi lại thuộc tính trong ảnh (giữ nguyên khoá để không gãy liên kết cũ)
  if (request.method === "PATCH") {
    const { id, alt, ai } = (await request.json()) as { id?: string; alt?: string; ai?: boolean };
    const row = id ? (await all<{ key: string; mime: string; filename: string }>(db(context), "SELECT key, mime, filename FROM media WHERE id = ?", id))[0] : undefined;
    if (!row) return Response.json({ error: "not found" }, { status: 404 });
    const obj = await env(context).MEDIA.get(row.key);
    if (!obj) return Response.json({ error: "Tệp không còn trên R2" }, { status: 404 });
    const bytes = new Uint8Array(await obj.arrayBuffer());
    let text = String(alt ?? "").trim().slice(0, 200) || null;
    let name: string | null = null;
    if (ai) {
      const d = await describeImage(context, bytes, row.mime);
      if (!d) return Response.json({ error: "AI không đọc được ảnh này (quá 5 MB hoặc định dạng không hỗ trợ)." }, { status: 422 });
      text = d.alt; name = d.name;
    }
    // Đổi tên tệp theo mô tả mới — chỉ khi chưa bài/trang nào chèn trực tiếp đường dẫn (không gãy link)
    let key = row.key;
    const used = await one(db(context), "SELECT 1 FROM post_translations WHERE instr(body, ?1) UNION ALL SELECT 1 FROM pages WHERE instr(draft, ?1) UNION ALL SELECT 1 FROM page_versions WHERE instr(content, ?1) LIMIT 1", row.key).catch(() => ({ x: 1 }));
    if (!used && (name || text) && row.mime.startsWith("image/")) key = await freeKey(context, mediaKey(row.key, name ?? text));
    const out = row.mime.startsWith("image/") ? stampImage(bytes, row.mime, imageMeta(author, text ?? titleFromFile(row.filename), text)) : bytes;
    await env(context).MEDIA.put(key, out, { httpMetadata: HTTP_META(row.mime) });
    if (key !== row.key) await env(context).MEDIA.delete(row.key);
    await run(db(context), "UPDATE media SET alt = ?, size = ?, key = ?, filename = ? WHERE id = ?", text, out.length, key, key.split("/").pop()!, id);
    await audit(context, request, p.user.id, ai ? "media.ai_name" : "media.alt", "media", id!, key !== row.key ? { from: row.key, to: key } : undefined);
    return Response.json({ ok: true, alt: text, key, url: mediaUrl(key), renamed: key !== row.key });
  }

  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return Response.json({ error: "Thiếu tệp" }, { status: 400 });
  if (!ALLOWED_MIME.has(file.type)) return Response.json({ error: `Không hỗ trợ định dạng ${file.type || "này"}` }, { status: 415 });
  if (file.size > MAX_UPLOAD) return Response.json({ error: "Tệp vượt quá 25 MB" }, { status: 413 });
  let alt = String(form.get("alt") ?? "").trim().slice(0, 200) || null;
  const bytes = file.type.startsWith("image/") ? new Uint8Array(await file.arrayBuffer()) : null;
  // Chưa có alt → AI nhìn ảnh, viết alt và đặt tên tệp (lỗi/ảnh quá lớn thì dùng tên gốc)
  let aiName: string | null = null;
  if (!alt && bytes && form.get("ai") !== "0" && (await moduleOn(context, "ai"))) {
    const d = await describeImage(context, bytes, file.type, String(form.get("hint") ?? "").slice(0, 200));
    if (d) { alt = d.alt; aiName = d.name; }
  }
  const key = await freeKey(context, mediaKey(file.name, aiName ?? alt));
  // Ảnh: bỏ siêu dữ liệu cũ (GPS, máy chụp, dấu AI/C2PA…) và gắn tiêu đề, alt, tác giả, bản quyền
  const body = bytes ? stampImage(bytes, file.type, imageMeta(author, alt ?? titleFromFile(file.name), alt)) : file.stream();
  const size = body instanceof Uint8Array ? body.length : file.size;
  await env(context).MEDIA.put(key, body, { httpMetadata: HTTP_META(file.type) });
  const id = uid("m_");
  await run(db(context), "INSERT INTO media (id, key, filename, mime, size, alt, uploaded_by) VALUES (?,?,?,?,?,?,?)", id, key, key.split("/").pop()!, file.type, size, alt, p.user.id);
  await audit(context, request, p.user.id, "media.upload", "media", id, { key });
  return Response.json({ id, key, filename: key.split("/").pop(), mime: file.type, size, alt, url: mediaUrl(key), created_at: Math.floor(Date.now() / 1000) });
}
