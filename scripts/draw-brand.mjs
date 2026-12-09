// Vẽ logo + avatar mặc định bằng rough.js (nét tay, màu đặc, không chuyển màu) → public/*.svg|png + ảnh chia sẻ OG.
// Chạy: node scripts/draw-brand.mjs   (cần rsvg-convert)
import rough from "roughjs";
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";

const C = { brand: "#ff6a3d", ink: "#1d1d1f", paper: "#ffffff", cream: "#fff1e8", mint: "#18c3a4" };
const gen = rough.generator();

/** drawable → chuỗi <path> */
const svg = (d) => gen.toPaths(d).map((p) =>
  `<path d="${p.d.replace(/(\d+\.\d{2})\d+/g, "$1")}" fill="${p.fill ?? "none"}" stroke="${p.stroke}" stroke-width="${p.strokeWidth}" stroke-linecap="round" stroke-linejoin="round"/>`).join("");
const doc = (vb, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vb} ${vb}">${body}</svg>\n`;

// ---------- Logo: ô vuông cam, chữ "b" + cốc cà phê nét tay, hơi nước pixel ----------
function logo() {
  const o = { seed: 7, roughness: 0.35, bowing: 0.3, disableMultiStroke: true, disableMultiStrokeFill: true, preserveVertices: true, curveStepCount: 14 };
  const w = { ...o, stroke: C.paper, strokeWidth: 4.6, disableMultiStroke: true };
  return [
    svg(gen.path("M14 4 H50 Q60 4 60 14 V50 Q60 60 50 60 H14 Q4 60 4 50 V14 Q4 4 14 4 Z", { ...o, fill: C.brand, fillStyle: "solid", stroke: C.ink, strokeWidth: 1.2 })),
    svg(gen.line(15, 14, 15, 44, w)),
    svg(gen.circle(22, 37, 14.5, w)),
    svg(gen.path("M33.5 29.5 H49 V38 A7.75 7.75 0 0 1 33.5 38 Z", { ...w, strokeWidth: 4.6 })),
    svg(gen.path("M49.5 31.5 H50.5 A3.75 3.75 0 0 1 50.5 39 H49", { ...w, strokeWidth: 3.2 })),
    ...[[35, 19, 1], [40, 13.5, 2], [45, 19, 3]].map(([x, y, s]) =>
      svg(gen.rectangle(x, y, 4, 4, { seed: s, roughness: 0.2, disableMultiStroke: true, preserveVertices: true, fill: C.paper, fillStyle: "solid", stroke: C.paper, strokeWidth: 0.8 }))),
  ].join("");
}

// ---------- Avatar: anh chàng lém lỉnh — tóc vểnh, nháy mắt, nhướn mày, cười nhếch, tai nghe đeo cổ ----------
function avatar() {
  const o = { seed: 11, roughness: 0.4, bowing: 0.3, disableMultiStroke: true, disableMultiStrokeFill: true, preserveVertices: true, curveStepCount: 16 };
  const solid = (fill, extra = {}) => ({ ...o, fill, fillStyle: "solid", stroke: C.ink, strokeWidth: 2, ...extra });
  const line = (w, extra = {}) => ({ ...o, stroke: C.ink, strokeWidth: w, ...extra });
  const skin = "#f7c59f", blush = "#ff9b7a";
  return `<defs><clipPath id="c"><circle cx="64" cy="64" r="62"/></clipPath></defs>` + [
    svg(gen.circle(64, 64, 124, solid(C.cream, { strokeWidth: 0 }))),
    `<g clip-path="url(#c)">`,
    // áo + cổ
    svg(gen.path("M12 134 C12 108 34 94 64 94 C94 94 116 108 116 134 Z", solid(C.brand, { seed: 21 }))),
    svg(gen.path("M55 80 H73 V96 Q64 102 55 96 Z", solid(skin, { seed: 22 }))),
    // tai nghe đeo cổ
    svg(gen.path("M38 98 Q64 116 90 98", line(5, { seed: 23 }))),
    svg(gen.ellipse(37, 98, 12, 16, solid(C.ink, { seed: 24, roughness: 0.2 }))),
    svg(gen.ellipse(91, 98, 12, 16, solid(C.ink, { seed: 25, roughness: 0.2 }))),
    `</g>`,
    // tai + mặt
    svg(gen.ellipse(36, 60, 12, 16, solid(skin, { seed: 26 }))),
    svg(gen.ellipse(92, 60, 12, 16, solid(skin, { seed: 27 }))),
    svg(gen.ellipse(64, 58, 56, 62, solid(skin, { seed: 28 }))),
    // tóc vểnh + lọn tóc dựng
    svg(gen.path("M36 52 C33 31 47 22 64 22 C82 22 95 31 92 52 C88 40 82 34 76 37 C72 29 63 29 59 34 C51 29 40 31 36 52 Z", solid(C.ink, { seed: 29 }))),
    svg(gen.path("M63 24 C60 14 67 9 73 13", line(3, { seed: 30 }))),
    svg(gen.path("M69 23 C70 16 76 15 79 18", line(2.5, { seed: 31 }))),
    // mày: trái nhướn, phải hạ
    svg(gen.path("M45 47.5 Q50.5 41.5 57 45", line(3, { seed: 32 }))),
    svg(gen.path("M71 48 L84 45", line(3, { seed: 33 }))),
    // mắt trái mở (có đốm sáng), mắt phải nháy
    svg(gen.circle(51, 53, 7.5, solid(C.ink, { seed: 34, roughness: 0.1 }))),
    svg(gen.circle(52.6, 51.6, 2.2, solid(C.paper, { seed: 35, roughness: 0, strokeWidth: 0 }))),
    svg(gen.path("M72 54 Q77.5 49 83 54", line(3, { seed: 36 }))),
    // má hồng, mũi, cười nhếch + lúm
    svg(gen.circle(45, 66, 8, solid(blush, { seed: 37, strokeWidth: 0 }))),
    svg(gen.circle(84, 65, 8, solid(blush, { seed: 38, strokeWidth: 0 }))),
    svg(gen.path("M64 57 Q60 64 66 65", line(2, { seed: 39 }))),
    svg(gen.path("M53 71 Q66 80 79 67", line(3, { seed: 40 }))),
    svg(gen.path("M79 67 L82 65", line(2.5, { seed: 41 }))),
    // điểm ảnh lấp lánh
    svg(gen.rectangle(101, 22, 6, 6, solid(C.mint, { seed: 16, roughness: 0.2, strokeWidth: 1.2 }))),
    svg(gen.rectangle(109, 32, 4, 4, solid(C.brand, { seed: 17, roughness: 0.2, strokeWidth: 1 }))),
    svg(gen.rectangle(18, 30, 4, 4, solid(C.mint, { seed: 18, roughness: 0.2, strokeWidth: 1 }))),
    svg(gen.circle(64, 64, 124, { ...o, seed: 23, roughness: 0.15, stroke: C.ink, strokeWidth: 2 })),
  ].join("");
}

const P = "public";
const mark = logo(), av = avatar();
writeFileSync(`${P}/logo.svg`, doc(64, mark));
writeFileSync(`${P}/favicon.svg`, doc(64, mark));
writeFileSync(`${P}/avatar.svg`, doc(128, av));

// Ảnh chia sẻ 1200×630: nền kem đặc, logo + tên + dòng mô tả
const pix = [[1010, 70, 1], [1060, 20, 2], [1110, 70, 3], [60, 520, 4], [96, 556, 5]].map(([x, y, s], i) =>
  svg(gen.rectangle(x, y, i < 3 ? 40 : 28, i < 3 ? 40 : 28, { seed: s, roughness: 0.6, fill: i % 2 ? C.mint : C.brand, fillStyle: "hachure", hachureGap: 5, stroke: C.ink, strokeWidth: 1.5 }))).join("");
const og = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
<rect width="1200" height="630" fill="${C.cream}"/>${pix}
<svg x="90" y="195" width="240" height="240" viewBox="0 0 64 64">${mark}</svg>
<text x="380" y="285" font-family="Avenir Next" font-weight="700" font-size="76" fill="${C.ink}">Trần Bảo Cường</text>
<text x="382" y="351" font-family="Avenir Next" font-weight="500" font-size="36" fill="#6e6e73">Làm game · Đồ hoạ · Kinh doanh cà phê</text>
<text x="382" y="421" font-family="Avenir Next" font-weight="600" font-size="32" fill="${C.brand}">baocuongutm.dev</text>
</svg>\n`;
writeFileSync("docs/og-source.svg", og);

const rs = (args, input) => execFileSync("rsvg-convert", args, input ? { input } : undefined);
writeFileSync(`${P}/logo-512.png`, rs(["-w", "512", `${P}/logo.svg`]));
writeFileSync(`${P}/avatar-256.png`, rs(["-w", "256", `${P}/avatar.svg`]));
writeFileSync(`${P}/apple-touch-icon.png`, rs(["-w", "180", "-b", C.brand, `${P}/logo.svg`]));
writeFileSync(`${P}/og.png`, rs(["-w", "1200", "-h", "630", "docs/og-source.svg"]));
// favicon.ico (16/32/48) cho trình duyệt cũ và trình đọc RSS
execFileSync("magick", ["-background", "none", "-density", "384", `${P}/logo.svg`, "-define", "icon:auto-resize=48,32,16", `${P}/favicon.ico`]);
// Mã phiên bản theo nội dung → URL đổi mỗi lần vẽ lại, trình duyệt/CDN không giữ bản cũ
const h = (f) => createHash("sha1").update(readFileSync(f)).digest("hex").slice(0, 8);
writeFileSync("app/lib/brand.ts", `// Tự sinh bởi scripts/draw-brand.mjs — đừng sửa tay\nexport const BRAND = {
  logo: "/logo.svg?v=${h(`${P}/logo.svg`)}",
  favicon: "/favicon.svg?v=${h(`${P}/favicon.svg`)}",
  avatar: "/avatar.svg?v=${h(`${P}/avatar.svg`)}",
  logoPng: "/logo-512.png?v=${h(`${P}/logo-512.png`)}",
  avatarPng: "/avatar-256.png?v=${h(`${P}/avatar-256.png`)}",
  appleIcon: "/apple-touch-icon.png?v=${h(`${P}/apple-touch-icon.png`)}",
  og: "/og.png?v=${h(`${P}/og.png`)}",
} as const;\n`);
console.log("ok");
