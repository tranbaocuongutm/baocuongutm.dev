#!/usr/bin/env node
// Chuyển 10 poster Ma Sói của trang cũ vào CMS: ảnh → R2, bố cục → D1 (song ngữ).
//   npm run seed:posters                → cục bộ
//   npm run seed:posters -- --remote    → Cloudflare
// Chạy lại an toàn: xoá và tạo lại bộ "ma-soi".
import { readdirSync } from "node:fs";
import { q, r2Put, runSql, target } from "./_lib.mjs";

const DIR = "legacy-assets/p";
const K = (f) => `posters/ma-soi/${f}`;

console.log(`Tải ảnh lên R2 (${target})…`);
for (const f of readdirSync(DIR).filter((f) => f.endsWith(".webp"))) {
  r2Put(K(f), `${DIR}/${f}`, "image/webp");
  process.stdout.write(".");
}
console.log(" xong");

const b = (size, tail, vi, en, style, think) => ({ type: "bubble", size, tail, text: { vi, en }, style, ...(think ? { think: true } : {}) });
const img = (f, vi, en, style, wobble) => ({ type: "image", src: K(f), alt: { vi, en }, style, ...(wobble ? { wobble: true } : {}) });
const sticker = (style) => ({ type: "sticker", text: { vi: "BOSS", en: "BOSS" }, style });

const posters = [
  { bg_media: K("dem-lang.webp"), layers: [
    b("big", "bl", "Đêm nay\nai là sói?", "Tonight,\nwho's the wolf?", { left: "6cqw", top: "7cqw" }),
    b("sm", "tr", "Không phải tui.\nTui đang ngủ.", "Not me.\nI was asleep.", { right: "6cqw", bottom: "16cqw" }),
    { type: "num", light: true }] },
  { bg_media: K("ghe-boss.webp"), layers: [
    b("mid", "bc", "Ghế này có người\nngồi rồi nha.", "This seat is\nalready taken.", { left: "50%", top: "6cqw", translate: "-50% 0", whiteSpace: "nowrap" }),
    b("sm", "tl", "…ngồi *bên trong* á?", "…taken from the *inside*?", { left: "6cqw", bottom: "10cqw" }, true),
    { type: "num", light: true }] },
  { bg_media: K("rung.webp"), layers: [
    b("mid", "bl", "Nghe nói rừng mới\ncó *boss*?", "Heard the new forest\nhas a *boss*?", { left: "6cqw", top: "8cqw" }),
    b("sm", "br", "Gâu.\n~(dịch: về đi anh)~", "Woof.\n~(translation: go home)~", { right: "6cqw", bottom: "32cqw" }),
    { type: "num" }] },
  { bg_color: "#f6c445", layers: [
    { type: "burst" }, { type: "ground" },
    img("heo-chua.webp", "Heo Lòi Chúa", "Boar Lord", { width: "70cqw", left: "8cqw", bottom: "15cqw" }, true),
    img("heo-rung.webp", "Heo rừng", "Wild boar", { width: "30cqw", right: "4cqw", bottom: "6cqw", transform: "scaleX(-1)" }),
    b("big", "br", "Ta là\n*Heo Lòi Chúa.*", "I am the\n*Boar Lord.*", { left: "6cqw", top: "7cqw" }),
    b("sm", "bl", "4 dây mới trói nổi ta.\nMấy chú có 1.", "Takes 4 ropes to hold me.\nYou brought 1.", { right: "5cqw", top: "47cqw" }),
    sticker({ left: "6cqw", bottom: "7cqw" })] },
  { bg_color: "#a9d8b8", layers: [
    { type: "burst" }, { type: "ground", color: "#8fb77a" },
    img("gau.webp", "Gấu ngựa", "Moon bear", { width: "74cqw", left: "13cqw", bottom: "16cqw" }, true),
    b("big", "br", "Đứng sát\nlà *ăn vả*.", "Stand close,\n*get slapped*.", { left: "6cqw", top: "8cqw" }),
    b("sm", "tl", "Không phải doạ đâu.", "Not a threat. A promise.", { right: "6cqw", bottom: "6cqw" }),
    sticker({ left: "6cqw", bottom: "7cqw", background: "#2b2118" })] },
  { bg_color: "#f2a98a", layers: [
    { type: "burst" }, { type: "ground", color: "#d9a46c" },
    img("bo-tot.webp", "Bò tót", "Gaur", { width: "70cqw", left: "15cqw", bottom: "16cqw", transform: "scaleX(-1)" }),
    b("mid", "br", "Kéo tui hả?\nThiếu người là\ntui *không nhích*.", "Pulling me?\nNot enough hands,\nI *won't budge*.", { left: "6cqw", top: "7cqw" }),
    b("sm", "tl", "…rồi hất văng luôn.", "…then I toss you.", { right: "6cqw", bottom: "6cqw" }),
    sticker({ left: "6cqw", bottom: "7cqw" })] },
  { bg_color: "#9fd1ea", layers: [
    { type: "ground", color: "#a6c98a" },
    img("nai.webp", "Hươu sao", "Sika deer", { width: "54cqw", right: "10cqw", bottom: "16cqw" }, true),
    b("big", "br", "Bắt được\nthì *bắt*.", "Catch me\n*if you can*.", { left: "6cqw", top: "8cqw" }),
    b("sm", "tr", "Tui chạy nhanh nhất rừng.", "Fastest legs in the forest.", { left: "6cqw", bottom: "6cqw" }),
    { type: "num" }] },
  { bg_media: K("chia-cong.webp"), layers: [
    b("mid", "bl", "Ủa sao tui\ncó *30%*?", "Wait, why do I\nonly get *30%*?", { right: "5cqw", bottom: "22cqw", rotate: "-3deg" }),
    b("sm", "tr", "Tại ông đứng nhìn.", "You just stood there.", { left: "5cqw", bottom: "5cqw" }),
    { type: "num" }] },
  { bg_media: K("ca-phe.webp"), layers: [
    b("mid", "bl", "Săn xong\nlàm ly cà phê\nkhông?", "Coffee\nafter the\nhunt?", { right: "5cqw", top: "40cqw" }),
    b("sm", "tr", "Ly này tui đãi. Heo thì không.", "Coffee's on me. The boar isn't.", { left: "5cqw", bottom: "6cqw" }),
    { type: "num" }] },
  { bg_media: K("ngay-lang.webp"), href: "https://online.decheviahe.com", layers: [
    b("big", "bc", "Vào chơi đi!", "Come play!", { left: "50%", top: "6cqw", translate: "-50% 0", whiteSpace: "nowrap" }),
    b("sm", "bl", "Thiếu đúng 1 người\nlà đủ kéo boss.", "We're one player short\nof pulling the boss.", { left: "6cqw", top: "34cqw" }),
    { type: "cta", text: { vi: "online.decheviahe.com", en: "online.decheviahe.com" } }] },
];

const sql = [
  "DELETE FROM poster_collections WHERE slug = 'ma-soi';",
  `INSERT INTO poster_collections (id, slug, title, link_url, link_label, is_featured, status) VALUES ('pc_masoi', 'ma-soi',
    ${q(JSON.stringify({ vi: "Ma Sói — rừng mới có boss", en: "Werewolf — a new forest with bosses" }))}, 'https://online.decheviahe.com',
    ${q(JSON.stringify({ vi: "chơi thử", en: "play it" }))}, 1, 'published');`,
  ...posters.map((p, i) => `INSERT INTO posters (id, collection_id, sort, bg_color, bg_media, href, layers) VALUES (${q(`ps_masoi_${i + 1}`)}, 'pc_masoi', ${(i + 1) * 10},
    ${q(p.bg_color ?? null)}, ${q(p.bg_media ?? null)}, ${q(p.href ?? null)}, ${q(JSON.stringify(p.layers))});`),
].join("\n");
runSql(sql);
console.log(`✓ Đã nạp ${posters.length} poster vào bộ "ma-soi" (${target}).`);
