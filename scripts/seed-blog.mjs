#!/usr/bin/env node
// Nạp các bài trong content/posts/*.md vào CMS (D1) + ảnh vào R2.
//   npm run seed:blog                 → cục bộ
//   npm run seed:blog -- --remote     → Cloudflare
// Ảnh minh hoạ tạo bằng Workers AI (FLUX.2 klein) một lần, lưu ở content/images/ để chạy lại không tốn thêm.
// Chạy lại an toàn: cập nhật bài theo slug, giữ nguyên id.
import { readFileSync, readdirSync, existsSync, mkdirSync, writeFileSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { q, r2Put, runSql, target } from "./_lib.mjs";
import { seoFileName, stampImage } from "../app/lib/image-meta.ts";
import { renameSync } from "node:fs";
import { tmpdir } from "node:os";

const AUTHOR = "Trần Bảo Cường";

const DIR = "content/posts", IMG = "content/images";
const ACCOUNT = process.env.CLOUDFLARE_ACCOUNT_ID ?? "992bee08cd30f08fddd80b5a0cb4c34f";
const MODEL = "@cf/black-forest-labs/flux-2-klein-9b";
const CATS = {
  game: { id: "cat_game", slug: "lam-game-do-hoa", name: { vi: "Làm game & đồ hoạ", en: "Game dev & graphics" } },
  cafe: { id: "cat_cafe", slug: "kinh-doanh-ca-phe", name: { vi: "Kinh doanh cà phê", en: "Coffee business" } },
};

function parse(file) {
  const raw = readFileSync(join(DIR, file), "utf8");
  const i = raw.indexOf("\n---\n");
  const meta = Object.fromEntries(raw.slice(0, i).split("\n").map((l) => { const k = l.indexOf(":"); return [l.slice(0, k).trim(), l.slice(k + 1).trim()]; }));
  return { ...meta, body: raw.slice(i + 5).trim() };
}

function token() {
  if (process.env.CLOUDFLARE_API_TOKEN) return process.env.CLOUDFLARE_API_TOKEN;
  execFileSync("npx", ["wrangler", "whoami"], { stdio: "ignore" }); // làm mới token OAuth
  const cfg = readFileSync(join(homedir(), ".wrangler/config/default.toml"), "utf8");
  return cfg.match(/^oauth_token\s*=\s*"([^"]+)"/m)?.[1];
}

async function genImage(prompt, out) {
  if (existsSync(out)) return;
  const fd = new FormData();
  fd.append("prompt", prompt); fd.append("width", "1216"); fd.append("height", "640");
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/ai/run/${MODEL}`, { method: "POST", headers: { Authorization: `Bearer ${token()}` }, body: fd });
  const j = await res.json();
  if (!j.success) throw new Error(`Workers AI: ${JSON.stringify(j.errors)}`);
  const tmp = out + ".raw.jpg";
  writeFileSync(tmp, Buffer.from(j.result.image, "base64"));
  // 1216×640 → 1200×630 (khổ Open Graph), JPEG gọn
  execFileSync("sips", ["--resampleWidth", "1200", tmp, "--out", tmp], { stdio: "ignore" });
  execFileSync("sips", ["--cropToHeightWidth", "630", "1200", "-s", "format", "jpeg", "-s", "formatOptions", "78", tmp, "--out", out], { stdio: "ignore" });
  execFileSync("rm", [tmp]);
}

mkdirSync(IMG, { recursive: true });
const posts = readdirSync(DIR).filter((f) => f.endsWith(".md")).sort().map(parse);
const now = Math.floor(Date.now() / 1000);
let sql = Object.values(CATS).map((c) => `INSERT INTO categories (id, slug, name) VALUES (${q(c.id)}, ${q(c.slug)}, ${q(JSON.stringify(c.name))}) ON CONFLICT(id) DO UPDATE SET slug=excluded.slug, name=excluded.name;`).join("\n") + "\n";

for (const p of posts) {
  process.stdout.write(`• ${p.slug} `);
  // Tên tệp SEO: ảnh bìa = slug bài; ảnh trong bài = mô tả (alt) không dấu
  const imgs = [["cover", p.cover, p.slug, p.title, p.excerpt],
    ...Object.keys(p).filter((k) => /^img\d+$/.test(k)).map((k) => {
      const m = p.body.match(new RegExp(`!\\[([^\\]]*)\\]\\(${k.toUpperCase()}(?:\\s+"([^"]*)")?\\)`));
      return [k, p[k], seoFileName(m?.[1] || `${p.slug} ${k}`), m?.[1] || p.title, m?.[2] || m?.[1] || p.title];
    })];
  const keys = {};
  const tags = p.tags.split(",").map((s) => s.trim()).filter(Boolean);
  for (const [name, prompt, base, alt, desc] of imgs) {
    const file = join(IMG, `${base}.jpg`);
    const old = join(IMG, `${p.slug}-${name}.jpg`); // tên cũ trước khi đổi
    if (!existsSync(file) && existsSync(old)) renameSync(old, file);
    await genImage(prompt, file);
    // Bỏ siêu dữ liệu cũ, gắn tiêu đề/alt/tác giả/bản quyền rồi mới đẩy lên R2
    const out = stampImage(new Uint8Array(readFileSync(file)), "image/jpeg", {
      title: name === "cover" ? p.title : alt, alt, description: desc, creator: AUTHOR,
      credit: `${AUTHOR} — baocuongutm.dev`, keywords: tags, url: "https://baocuongutm.dev",
    });
    const tmp = join(tmpdir(), `seed-${base}.jpg`);
    writeFileSync(tmp, out);
    const key = `blog/${base}.jpg`;
    r2Put(key, tmp, "image/jpeg");
    execFileSync("rm", [tmp]);
    keys[name] = { key, size: out.length, alt, id: `md_${p.slug.slice(0, 40)}_${name}` };
    process.stdout.write(".");
  }
  let body = p.body;
  for (const [name, k] of Object.entries(keys)) if (name !== "cover") body = body.replaceAll(`](${name.toUpperCase()}`, `](/media/${k.key}`);
  const id = `p_${p.slug.slice(0, 40)}`;
  const at = now - Number(p.order) * 3 * 3600; // bài 1 mới nhất
  for (const [name, k] of Object.entries(keys))
    sql += `INSERT INTO media (id, key, filename, mime, size, width, height, alt) VALUES (${q(k.id)}, ${q(k.key)}, ${q(k.key.split("/").pop())}, 'image/jpeg', ${k.size}, 1200, 630, ${q(k.alt)}) ON CONFLICT(id) DO UPDATE SET key=excluded.key, filename=excluded.filename, size=excluded.size, alt=excluded.alt;\n`;
  sql += `INSERT INTO posts (id, type, status, cover_media, category_id, published_at, updated_at) VALUES (${q(id)}, 'post', 'published', ${q(keys.cover.id)}, ${q(CATS[p.category].id)}, ${at}, ${now})
    ON CONFLICT(id) DO UPDATE SET status='published', cover_media=excluded.cover_media, category_id=excluded.category_id, updated_at=excluded.updated_at;\n`;
  sql += `INSERT INTO post_translations (post_id, lang, slug, title, excerpt, body, seo_title, seo_desc, updated_at) VALUES (${q(id)}, 'vi', ${q(p.slug)}, ${q(p.title)}, ${q(p.excerpt)}, ${q(body)}, ${q(p.seo_title)}, ${q(p.seo_desc)}, ${now})
    ON CONFLICT(post_id, lang) DO UPDATE SET slug=excluded.slug, title=excluded.title, excerpt=excluded.excerpt, body=excluded.body, seo_title=excluded.seo_title, seo_desc=excluded.seo_desc, updated_at=excluded.updated_at;\n`;
  sql += `DELETE FROM post_tags WHERE post_id = ${q(id)};\n`;
  for (const name of p.tags.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean)) {
    const slug = name.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    sql += `INSERT OR IGNORE INTO tags (id, slug, name) VALUES (${q("tg_" + slug.slice(0, 30))}, ${q(slug)}, ${q(name)});\n`;
    sql += `INSERT OR IGNORE INTO post_tags (post_id, tag_id) SELECT ${q(id)}, id FROM tags WHERE slug = ${q(slug)};\n`;
  }
  console.log(" ok");
}
runSql(sql);
console.log(`✓ Đã nạp ${posts.length} bài (${target}).`);
