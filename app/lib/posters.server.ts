import type { RouterContextProvider } from "react-router";
import { all, db, json, one } from "./db.server";
import type { L10n } from "./i18n";
import { assetUrl, type Layer, type PosterData } from "./poster";

export type Collection = { id: string; slug: string; title: L10n; link_url: string | null; link_label: L10n; is_featured: number; status: string };

const rowToPoster = (r: { id: string; bg_color: string | null; bg_media: string | null; href: string | null; layers: string }): PosterData => ({
  id: r.id, bg_color: r.bg_color, bg_url: r.bg_media ? assetUrl(r.bg_media) : null, href: r.href, layers: json<Layer[]>(r.layers, []),
});

export async function getCollection(context: Readonly<RouterContextProvider>, where: { slug?: string; featured?: boolean; id?: string }, includeDraft = false) {
  const d = db(context);
  const c = await one<{ id: string; slug: string; title: string; link_url: string | null; link_label: string | null; is_featured: number; status: string }>(d,
    where.id ? "SELECT * FROM poster_collections WHERE id = ?"
      : where.slug ? "SELECT * FROM poster_collections WHERE slug = ?"
        : "SELECT * FROM poster_collections WHERE is_featured = 1 AND status='published' ORDER BY created_at DESC LIMIT 1",
    ...(where.id ? [where.id] : where.slug ? [where.slug] : []));
  if (!c || (!includeDraft && c.status !== "published")) return null;
  const rows = await all<{ id: string; bg_color: string | null; bg_media: string | null; href: string | null; layers: string; status: string; sort: number }>(d,
    `SELECT * FROM posters WHERE collection_id = ? ${includeDraft ? "" : "AND status='published'"} ORDER BY sort, id`, c.id);
  const collection: Collection = { ...c, title: json(c.title, {}), link_label: json(c.link_label, {}) };
  return { collection, posters: rows.map(rowToPoster), raw: rows };
}
