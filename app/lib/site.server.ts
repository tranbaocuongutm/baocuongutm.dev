// Đọc cấu hình site, theme đang bật, module — dùng ở mọi trang.
import type { RouterContextProvider } from "react-router";
import { all, db, json, one } from "./db.server";
import type { L10n } from "./i18n";

export type ThemeTokens = {
  light: Record<"bg" | "ink" | "muted" | "paper" | "accent" | "accent2", string>;
  dark: Record<"bg" | "ink" | "muted" | "paper" | "accent" | "accent2", string>;
  font: string;
  radius: number;
  rough: { roughness: number; bowing: number; strokeWidth: number; fillStyle: string };
};
export type SiteSettings = {
  name: string; handle: string; languages: string[]; defaultLang: string;
  bio: L10n; chips: Record<string, string[]>;
  socials: { kind: "github" | "facebook" | "zalo" | "tiktok" | "youtube" | "x"; url: string }[];
};
export type ModuleKey = "blog" | "posters" | "crm" | "contact" | "ai" | "api" | "embed" | "gallery" | "email";
export type Modules = Record<ModuleKey, { enabled: boolean; settings: Record<string, unknown> }>;

export async function getSite(context: Readonly<RouterContextProvider>) {
  const d = db(context);
  const [settingRow, themeRow, moduleRows] = await d.batch([
    d.prepare("SELECT value FROM settings WHERE key = 'site'"),
    d.prepare("SELECT id, name, tokens FROM themes WHERE is_active = 1 LIMIT 1"),
    d.prepare("SELECT key, enabled, settings FROM extensions"),
  ]);
  const site = json<SiteSettings>((settingRow.results[0] as { value: string } | undefined)?.value, DEFAULT_SITE);
  const t = themeRow.results[0] as { id: string; name: string; tokens: string } | undefined;
  const theme = { id: t?.id ?? "paper", tokens: json<ThemeTokens>(t?.tokens, DEFAULT_THEME) };
  const modules = Object.fromEntries(
    (moduleRows.results as { key: ModuleKey; enabled: number; settings: string }[]).map((m) => [
      m.key, { enabled: !!m.enabled, settings: json(m.settings, {}) },
    ]),
  ) as Modules;
  return { site, theme, modules };
}

/** Extension phải được cài và bật, nếu không coi như trang không tồn tại */
export async function requireModule(context: Readonly<RouterContextProvider>, key: ModuleKey) {
  const m = await one<{ enabled: number }>(db(context), "SELECT enabled FROM extensions WHERE key = ?", key);
  if (!m?.enabled) throw new Response("Extension đang tắt", { status: 404 });
}

export async function moduleSettings<T>(context: Readonly<RouterContextProvider>, key: ModuleKey, fallback: T) {
  const m = await one<{ settings: string }>(db(context), "SELECT settings FROM extensions WHERE key = ?", key);
  return { ...fallback, ...json<Partial<T>>(m?.settings, {}) } as T;
}

export async function moduleOn(context: Readonly<RouterContextProvider>, key: ModuleKey) {
  return !!(await one<{ enabled: number }>(db(context), "SELECT enabled FROM extensions WHERE key = ?", key))?.enabled;
}

export async function enabledExtensions(context: Readonly<RouterContextProvider>) {
  const rows = await all<{ key: string }>(db(context), "SELECT key FROM extensions WHERE enabled = 1");
  return new Set(rows.map((r) => r.key));
}

export const listThemes = (context: Readonly<RouterContextProvider>) =>
  all<{ id: string; name: string; tokens: string; is_active: number }>(db(context), "SELECT * FROM themes ORDER BY is_active DESC, created_at");

export const DEFAULT_THEME: ThemeTokens = {
  light: { bg: "#f4ead7", ink: "#2b2118", muted: "#7a6a58", paper: "#fffaf0", accent: "#d2462b", accent2: "#18c3a4" },
  dark: { bg: "#1c1712", ink: "#f4ead7", muted: "#a8977f", paper: "#2a221a", accent: "#ff6a3d", accent2: "#18c3a4" },
  font: "Baloo 2", radius: 18, rough: { roughness: 1.6, bowing: 1.2, strokeWidth: 2, fillStyle: "hachure" },
};
const DEFAULT_SITE: SiteSettings = {
  name: "Trần Bảo Cường", handle: "baocuongutm", languages: ["vi", "en"], defaultLang: "vi",
  bio: { vi: "" }, chips: {}, socials: [],
};

/** Biến theme thành CSS custom properties, render phía server để không nháy màu */
export function themeCss(t: ThemeTokens) {
  const vars = (c: ThemeTokens["light"]) => Object.entries(c).map(([k, v]) => `--${k}:${v}`).join(";");
  return `:root{${vars(t.light)};--radius:${t.radius}px;--font:"${t.font}"}
:root[data-mode=dark]{${vars(t.dark)}}
@media (prefers-color-scheme:dark){:root:not([data-mode=light]){${vars(t.dark)}}}`;
}
