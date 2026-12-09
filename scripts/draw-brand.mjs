// Vẽ logo + avatar mặc định bằng rough.js (nét tay, màu đặc, không chuyển màu) → public/*.svg|png + ảnh chia sẻ OG.
// Chạy: node scripts/draw-brand.mjs   (cần rsvg-convert)
import rough from "roughjs";
import { writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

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

// ---------- Avatar: nền kem, người cam đeo tai nghe đen ----------
function avatar() {
  const o = { seed: 11, roughness: 0.45, bowing: 0.35, disableMultiStroke: true, disableMultiStrokeFill: true, preserveVertices: true, curveStepCount: 14 };
  const solid = (fill, extra = {}) => ({ ...o, fill, fillStyle: "solid", stroke: C.ink, strokeWidth: 2, ...extra });
  return `<defs><clipPath id="c"><circle cx="64" cy="64" r="62"/></clipPath></defs>` + [
    svg(gen.circle(64, 64, 124, solid(C.cream, { strokeWidth: 0 }))),
    `<g clip-path="url(#c)">` + svg(gen.path("M16 134 C16 104 37 80 64 80 C91 80 112 104 112 134 Z", solid(C.brand))) + `</g>`,
    svg(gen.circle(64, 52, 44, solid(C.brand, { seed: 12 }))),
    svg(gen.arc(64, 56, 54, 54, Math.PI, 2 * Math.PI, false, { ...o, seed: 13, stroke: C.ink, strokeWidth: 4.5 })),
    svg(gen.rectangle(34, 50, 9, 15, solid(C.ink, { seed: 14, roughness: 0.25 }))),
    svg(gen.rectangle(85, 50, 9, 15, solid(C.ink, { seed: 15, roughness: 0.25 }))),
    svg(gen.rectangle(95, 22, 6, 6, solid(C.mint, { seed: 16, roughness: 0.4, strokeWidth: 1.2 }))),
    svg(gen.rectangle(104, 31, 4, 4, solid(C.brand, { seed: 17, roughness: 0.4, strokeWidth: 1 }))),
    svg(gen.rectangle(23, 28, 4, 4, solid(C.mint, { seed: 18, roughness: 0.4, strokeWidth: 1 }))),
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
console.log("ok");
