// Hình vẽ kỹ thuật từ JSON → SVG, chạy trên máy chủ (không cần JS ở trình duyệt), màu theo giao diện sáng/tối.
// Mỗi hàm nhận dữ liệu đã đọc từ JSON; sai dữ liệu thì ném Error với câu dễ hiểu để người viết sửa.
type P = [number, number];
export const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const r = (n: number) => String(Math.round(n * 100) / 100);
const fail = (m: string): never => { throw new Error(m); };
const num = (v: unknown, what: string): number => (typeof v === "number" && Number.isFinite(v) ? v : fail(`${what} phải là số`));
const pt = (v: unknown, what: string): P => (Array.isArray(v) && v.length === 2 ? [num(v[0], what), num(v[1], what)] : fail(`${what} phải là [x, y]`));
const list = <T,>(v: unknown, what: string, max = 400): T[] => (!Array.isArray(v) ? fail(`thiếu danh sách "${what}"`) : v.length > max ? fail(`"${what}" quá ${max} mục`) : (v as T[]));
const color = (i: number) => `var(--c${(i % 6) + 1})`;
const text = (x: number, y: number, s: unknown, a = "middle", extra = "") => `<text x="${r(x)}" y="${r(y)}" text-anchor="${a}"${extra}>${esc(s)}</text>`;
const svg = (w: number, h: number, label: string, body: string) =>
  `<div class="fig-scroll"><svg viewBox="0 0 ${r(w)} ${r(h)}" role="img" aria-label="${esc(label)}" style="max-width:${r(w)}px">${body}</svg></div>`;
const width = (s: string, size = 13) => s.length * size * 0.56;

// ───────── Biểu đồ: đường, điểm, cột; sai số; trục log ─────────
type Axis = { label?: string; min?: number; max?: number; log?: boolean };
type Series = { name?: string; data: unknown[]; style?: "line" | "points" | "both"; dash?: boolean };
function ticks(lo: number, hi: number, log?: boolean): number[] {
  if (log) { const o: number[] = []; for (let e = Math.floor(Math.log10(lo) + 1e-9); e <= Math.ceil(Math.log10(hi) - 1e-9); e++) o.push(10 ** e); return o; }
  const raw = (hi - lo) / 5 || 1, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].find((m) => m * mag >= raw)! * mag, o: number[] = [];
  for (let v = Math.floor(lo / step + 1e-9) * step; v <= hi + step * 0.999; v += step) o.push(Number(v.toPrecision(10)));
  return o;
}
const fmt = (v: number, lang: string) => (v !== 0 && (Math.abs(v) >= 1e6 || Math.abs(v) < 1e-3) ? v.toExponential(0).replace("e+", "e") : v.toLocaleString(lang === "vi" ? "vi-VN" : "en-US", { maximumFractionDigits: 4 }));

/** Số trên trục log: từ 10⁴ viết dạng luỹ thừa cho gọn, khỏi đè lên tên trục */
const pow10 = (v: number, lang: string) => { const e = Math.round(Math.log10(v)); return Math.abs(e) >= 4 && Math.abs(v / 10 ** e - 1) < 1e-9 ? `10${[...String(e)].map((c) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[Number(c)] ?? "⁻").join("")}` : fmt(v, lang); };
export function chart(d: Record<string, unknown>, lang = "vi") {
  const kind = String(d.type ?? "line"), X = (d.x ?? {}) as Axis, Y = (d.y ?? {}) as Axis;
  if (!["line", "scatter", "bar"].includes(kind)) fail('chart: "type" chỉ nhận line, scatter, bar');
  const ser = list<Series>(d.series, "series", 6), cats = kind === "bar" ? list<string>(d.categories, "categories", 40) : [];
  const W = 680, H = 380, L = 70, T = 16 + (ser.some((s) => s.name) ? 26 : 0), R = 30, B = 58;
  const pts = ser.map((s, i) => list<unknown>(s.data, `series[${i}].data`, 2000).map((p, j): [number, number, number] => {
    if (kind === "bar") return Array.isArray(p) ? [j, num(p[0], "giá trị cột"), num(p[1] ?? 0, "sai số")] : [j, num(p, "giá trị cột"), 0];
    if (!Array.isArray(p)) fail("mỗi điểm phải là [x, y] hoặc [x, y, sai số]");
    const q = p as unknown[]; return [num(q[0], "x"), num(q[1], "y"), num(q[2] ?? 0, "sai số")];
  }));
  if (kind === "bar") pts.forEach((p) => p.length !== cats.length && fail('số giá trị phải bằng số "categories"'));
  const flat = pts.flat(); if (!flat.length) fail("chưa có số liệu");
  const ys = flat.flatMap((p) => [p[1] - p[2], p[1] + p[2]]), xs = flat.map((p) => p[0]);
  if (X.log && Math.min(...xs) <= 0 || Y.log && Math.min(...ys) <= 0) fail("trục log cần mọi giá trị lớn hơn 0");
  let y0 = Y.min ?? Math.min(...ys), y1 = Y.max ?? Math.max(...ys);
  if (kind === "bar" && !Y.log) { y0 = Math.min(0, y0); y1 = Math.max(0, y1); }
  if (y0 === y1) y1 = y0 + 1;
  const yt = ticks(y0, y1, Y.log); y0 = Y.min ?? yt[0]; y1 = Y.max ?? yt[yt.length - 1];
  let x0 = X.min ?? Math.min(...xs), x1 = X.max ?? Math.max(...xs); if (x0 === x1) x1 = x0 + 1;
  const xt = kind === "bar" ? [] : ticks(x0, x1, X.log); if (xt.length) { x0 = X.min ?? xt[0]; x1 = X.max ?? xt[xt.length - 1]; }
  const sc = (v: number, a: number, b: number, log?: boolean) => (log ? (Math.log10(v) - Math.log10(a)) / (Math.log10(b) - Math.log10(a)) : (v - a) / (b - a));
  const pw = W - L - R, ph = H - T - B;
  const sx = (v: number) => (kind === "bar" ? L + ((v + 0.5) / cats.length) * pw : L + sc(v, x0, x1, X.log) * pw), sy = (v: number) => T + (1 - sc(v, y0, y1, Y.log)) * ph;
  let o = "";
  for (const v of yt) if (v >= y0 - 1e-12 && v <= y1 + 1e-12) o += `<path class="grid" d="M${L} ${r(sy(v))}H${W - R}"/>${text(L - 8, sy(v) + 4, (Y.log ? pow10(v, lang) : fmt(v, lang)), "end", ' class="tick"')}`;
  for (const v of xt) if (v >= x0 - 1e-12 && v <= x1 + 1e-12) o += `<path class="axis" d="M${r(sx(v))} ${H - B}v5"/>${text(sx(v), H - B + 19, (X.log ? pow10(v, lang) : fmt(v, lang)), "middle", ' class="tick"')}`;
  const base = kind === "bar" && !Y.log ? sy(Math.min(Math.max(0, y0), y1)) : H - B;
  pts.forEach((p, i) => {
    const c = color(i), s = ser[i];
    if (kind === "bar") {
      const g = (pw / cats.length) * 0.72, bw = g / ser.length;
      for (const [x, y] of p) { const px = sx(x) - g / 2 + i * bw, a = sy(y); o += `<rect x="${r(px + 1)}" y="${r(Math.min(a, base))}" width="${r(bw - 2)}" height="${r(Math.abs(base - a))}" fill="${c}"/>`; }
      for (const [x, y, e] of p) if (e) { const cx = sx(x) - g / 2 + (i + 0.5) * bw; o += `<path class="err" d="M${r(cx)} ${r(sy(y - e))}V${r(sy(y + e))}m-4 0h8M${r(cx - 4)} ${r(sy(y - e))}h8"/>`; }
      return;
    }
    const st = s.style ?? (kind === "scatter" ? "points" : p.length > 40 ? "line" : "both");
    if (st !== "points") o += `<polyline points="${p.map((q) => `${r(sx(q[0]))},${r(sy(q[1]))}`).join(" ")}" fill="none" stroke="${c}" stroke-width="2"${s.dash ? ' stroke-dasharray="6 5"' : ""}/>`;
    for (const [x, y, e] of p) {
      if (e) o += `<path d="M${r(sx(x))} ${r(sy(y - e))}V${r(sy(y + e))}m-4 0h8M${r(sx(x) - 4)} ${r(sy(y - e))}h8" stroke="${c}" fill="none"/>`;
      if (st !== "line") o += i % 2 ? `<rect x="${r(sx(x) - 3.5)}" y="${r(sy(y) - 3.5)}" width="7" height="7" fill="${c}"/>` : `<circle cx="${r(sx(x))}" cy="${r(sy(y))}" r="3.8" fill="${c}"/>`;
    }
  });
  o += `<path class="axis" d="M${L} ${T}V${H - B}H${W - R}"/>`;
  cats.forEach((c, i) => { o += text(sx(i), H - B + 19, c, "middle", ' class="tick"'); });
  if (X.label) o += text(L + pw / 2, H - 12, X.label);
  if (Y.label) o += text(0, 0, Y.label, "middle", ` transform="translate(16 ${r(T + ph / 2)}) rotate(-90)"`);
  let lx = L; ser.forEach((s, i) => { if (!s.name) return; o += `<rect x="${r(lx)}" y="9" width="14" height="10" fill="${color(i)}"/>${text(lx + 20, 18, s.name, "start")}`; lx += 40 + width(s.name); });
  // Bảng số liệu đi kèm: đọc được bằng trình đọc màn hình và để người khác kiểm lại
  const head = [kind === "bar" ? "" : X.label ?? "x", ...ser.map((s, i) => s.name ?? Y.label ?? `y${i + 1}`)];
  const keys = kind === "bar" ? cats.map((_, i) => i) : [...new Set(xs)].sort((a, b) => a - b);
  const table = keys.length > 60 ? "" : `<details class="fig-data"><summary>${lang === "vi" ? "Số liệu" : "Data"}</summary><table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${keys.map((k) =>
    `<tr><td>${esc(kind === "bar" ? cats[k] : fmt(k, lang))}</td>${pts.map((p) => { const q = p.find((z) => z[0] === k); return `<td>${q ? fmt(q[1], lang) + (q[2] ? ` ± ${fmt(q[2], lang)}` : "") : ""}</td>`; }).join("")}</tr>`).join("")}</tbody></table></details>`;
  return svg(W, H, String(d.caption ?? "Biểu đồ"), o) + table;
}

// ───────── Sơ đồ nguyên lý mạch điện (toạ độ lưới, 1 ô = 24 px) ─────────
const G = 24;
/** Thân linh kiện hai chân, vẽ quanh gốc theo trục x; half = nửa bề dài thân */
const TWO: Record<string, [half: number, body: string]> = {
  R: [18, '<path d="M-18 0l3 -7 6 14 6 -14 6 14 6 -14 6 14 3 -7"/>'],
  C: [4, '<path d="M-4 -11V11M4 -11V11"/>'],
  CP: [4, '<path d="M-4 -11V11M7 -11Q1 0 7 11"/><path d="M-14 -9h6m-3 -3v6" stroke-width="1.2"/>'],
  L: [20, '<path d="M-20 0a5 6 0 0 1 10 0a5 6 0 0 1 10 0a5 6 0 0 1 10 0a5 6 0 0 1 10 0"/>'],
  D: [9, '<path d="M-9 -9L9 0L-9 9ZM9 -9V9"/>'],
  LED: [9, '<path d="M-9 -9L9 0L-9 9ZM9 -9V9M2 -12l6 -8m-4 1l4 -1 0 4M9 -10l6 -8m-4 1l4 -1 0 4"/>'],
  ZD: [9, '<path d="M-9 -9L9 0L-9 9ZM5 -11L9 -9V9L13 11"/>'],
  SW: [14, '<path d="M-14 0L12 -11"/><circle cx="-14" cy="0" r="2.4"/><circle cx="14" cy="0" r="2.4"/>'],
  BTN: [12, '<path d="M-12 -8H12M0 -8V-15M-6 -15H6"/><circle cx="-12" cy="0" r="2.4"/><circle cx="12" cy="0" r="2.4"/>'],
  BAT: [7, '<path d="M-7 -12V12M-2 -6V6M3 -12V12M7 -6V6"/><path d="M-17 -9h6m-3 -3v6" stroke-width="1.2"/>'],
  V: [14, '<circle r="14"/><path d="M-10 0h6m-3 -3v6M5 0h5" stroke-width="1.3"/>'],
  I: [14, '<circle r="14"/><path d="M-8 0H8m-5 -4l5 4 -5 4"/>'],
  AC: [14, '<circle r="14"/><path d="M-8 0q4 -9 8 0t8 0"/>'],
  F: [14, '<rect x="-14" y="-5" width="28" height="10"/><path d="M-14 0H14"/>'],
  XTAL: [8, '<path d="M-8 -9V9M8 -9V9"/><rect x="-4" y="-10" width="8" height="20"/>'],
  LDR: [18, '<rect x="-18" y="-6" width="36" height="12"/><path d="M-10 -20l6 10m-1 -5l1 5 -5 -2M0 -20l6 10m-1 -5l1 5 -5 -2"/>'],
  NTC: [18, '<rect x="-18" y="-6" width="36" height="12"/><path d="M-16 12h6L12 -12"/>'],
  POT: [18, '<rect x="-18" y="-6" width="36" height="12"/><path d="M-12 14L12 -14m-7 1l7 -1 -1 7"/>'],
  M: [14, '<circle r="14"/><path d="M-6 6V-6L0 2L6 -6V6"/>'],
  LAMP: [14, '<circle r="14"/><path d="M-10 -10L10 10M-10 10L10 -10"/>'],
  SPK: [6, '<path d="M-6 -7H6V7H-6ZM-6 -7L-14 -16H14L6 -7"/>'],
};
type Part = { t: string; at: P; to?: P; name?: string; value?: string; size?: P; flip?: boolean; pins?: Partial<Record<"left" | "right" | "top" | "bottom", string[]>> };
export function circuit(d: Record<string, unknown>) {
  const parts = list<Part>(d.parts, "parts"), wires = list<P[]>(d.wires ?? [], "wires");
  let o = "", labels = ""; const ends: P[] = [], box = [Infinity, Infinity, -Infinity, -Infinity];
  const see = (x: number, y: number) => { box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y); };
  const lab = (x: number, y: number, s: unknown, a = "middle", cls = "") => { if (s == null || s === "") return; const w = width(String(s), 12); see(a === "end" ? x - w : a === "start" ? x : x - w / 2, y - 11); see(a === "start" ? x + w : a === "end" ? x : x + w / 2, y + 4); labels += text(x, y, s, a, cls ? ` class="${cls}"` : ""); };
  for (const [i, p] of parts.entries()) {
    const w = `parts[${i}] (${p.name ?? p.t})`, [ax, ay] = pt(p.at, `${w}.at`), x = ax * G, y = ay * G;
    if (TWO[p.t]) {
      const [bx, by] = pt(p.to, `${w}.to`), X = bx * G, Y = by * G, len = Math.hypot(X - x, Y - y), [half, body] = TWO[p.t];
      if (len < half * 2) fail(`${w}: hai chân quá gần, cần cách nhau ít nhất ${Math.ceil(half * 2 / G)} ô`);
      const cx = (x + X) / 2, cy = (y + Y) / 2, ux = (X - x) / len, uy = (Y - y) / len, vert = Math.abs(uy) > 0.7;
      o += `<path d="M${r(x)} ${r(y)}L${r(cx - ux * half)} ${r(cy - uy * half)}M${r(cx + ux * half)} ${r(cy + uy * half)}L${r(X)} ${r(Y)}"/><g transform="translate(${r(cx)} ${r(cy)}) rotate(${r((Math.atan2(uy, ux) * 180) / Math.PI)})">${body}</g>`;
      see(x - 16, y - 16); see(X + 16, Y + 16); see(X - 16, Y - 16); see(x + 16, y + 16); ends.push([ax, ay], [bx, by]);
      if (vert) { lab(cx + 20, cy - 2, p.name, "start", "ref"); lab(cx + 20, cy + 13, p.value, "start"); }
      else { lab(cx, cy - 22, p.name, "middle", "ref"); lab(cx, cy + 26, p.value); }
    } else if (p.t === "GND") { o += `<path d="M${r(x)} ${r(y)}v8M${r(x - 10)} ${r(y + 8)}h20M${r(x - 6)} ${r(y + 12)}h12M${r(x - 2)} ${r(y + 16)}h4"/>`; see(x - 12, y); see(x + 12, y + 18); ends.push([ax, ay]); }
    else if (p.t === "VCC") { o += `<path d="M${r(x)} ${r(y)}v-9M${r(x - 9)} ${r(y - 9)}h18"/>`; ends.push([ax, ay]); lab(x, y - 14, p.name ?? "VCC", "middle", "ref"); see(x, y); }
    else if (p.t === "NET") { ends.push([ax, ay]); o += `<circle cx="${r(x)}" cy="${r(y)}" r="3" class="hollow"/>`; lab(x + (p.flip ? 8 : -8), y + 4, p.name, p.flip ? "start" : "end", "ref"); see(x, y); }
    else if (["NPN", "PNP", "NMOS", "PMOS"].includes(p.t)) {
      // at = chân B/G; C/D ở (+1,−2) [PNP/PMOS: E/S ở trên], E/S ở (+1,+2)
      const mos = p.t.endsWith("MOS"), n = p.t[0] === "N";
      const arrow = mos ? (n ? "M9 0l8 -4v8z" : "M24 0l-8 -4v8z") : n ? "M24 24l-9 -3 5 -6z" : "M10 -9l9 -3 -5 -7z";
      o += `<g transform="translate(${r(x)} ${r(y)})"><circle cx="16" cy="0" r="21"/>${mos ? '<path d="M0 0H4V-11V11M9 -13V-7M9 -3V3M9 7V13M9 -10H24V-48M9 10H24V48M9 0H24V10"/>' : '<path d="M0 0H8M8 -12V12M8 -5L24 -24V-48M8 5L24 24V48"/>'}<path d="${arrow}" class="solid"/></g>`;
      ends.push([ax, ay], [ax + 1, ay - 2], [ax + 1, ay + 2]); see(x - 6, y - 48); see(x + 40, y + 48);
      lab(x + 42, y - 2, p.name, "start", "ref"); lab(x + 42, y + 13, p.value, "start");
    } else if (p.t === "OPAMP") {
      // at = đầu vào đảo (−); không đảo (+) ở (0,+2); đầu ra ở (+4,+1)
      o += `<g transform="translate(${r(x)} ${r(y)})"><path d="M0 0H14M0 48H14M14 -16V64L80 24ZM80 24H96M20 0h8M20 48h8m-4 -4v8"/></g>`;
      ends.push([ax, ay], [ax, ay + 2], [ax + 4, ay + 1]); see(x, y - 18); see(x + 96, y + 66); lab(x + 40, y + 28, p.name, "middle", "ref"); lab(x + 58, y + 68, p.value);
    } else if (p.t === "IC") {
      const [w2, h2] = pt(p.size ?? [6, 6], `${w}.size`), PW = w2 * G, PH = h2 * G, s = p.pins ?? {};
      o += `<rect x="${r(x)}" y="${r(y)}" width="${r(PW)}" height="${r(PH)}" class="ic"/>`; see(x - G, y - 6); see(x + PW + G, y + PH + 6);
      // chân thứ i cách góc (i+1) ô, nối dài ra ngoài 1 ô; "" = bỏ trống vị trí đó
      const side = (names: string[] | undefined, f: (k: number) => { a: P; b: P; tx: number; ty: number; an: string }) => (names ?? []).forEach((nm, k) => {
        if (!nm) return; const q = f(k + 1); o += `<path d="M${r(q.a[0] * G)} ${r(q.a[1] * G)}L${r(q.b[0] * G)} ${r(q.b[1] * G)}"/>`; ends.push(q.b); see(q.b[0] * G, q.b[1] * G); labels += text(q.tx, q.ty, nm, q.an, ' class="pin"'); });
      side(s.left, (k) => ({ a: [ax, ay + k], b: [ax - 1, ay + k], tx: x + 5, ty: y + k * G + 4, an: "start" }));
      side(s.right, (k) => ({ a: [ax + w2, ay + k], b: [ax + w2 + 1, ay + k], tx: x + PW - 5, ty: y + k * G + 4, an: "end" }));
      side(s.top, (k) => ({ a: [ax + k, ay], b: [ax + k, ay - 1], tx: x + k * G, ty: y + 13, an: "middle" }));
      side(s.bottom, (k) => ({ a: [ax + k, ay + h2], b: [ax + k, ay + h2 + 1], tx: x + k * G, ty: y + PH - 5, an: "middle" }));
      lab(x + PW / 2, y + PH / 2 - 1, p.name, "middle", "ref"); lab(x + PW / 2, y + PH / 2 + 14, p.value);
    } else if (p.t === "TEXT") lab(x, y, p.name, "start"); else fail(`${w}: chưa có ký hiệu "${p.t}"`);
  }
  const segs: [P, P][] = [];
  for (const [i, q] of wires.entries()) {
    const path = list<P>(q, `wires[${i}]`).map((v) => pt(v, `wires[${i}]`)); if (path.length < 2) fail(`wires[${i}] cần ít nhất 2 điểm`);
    o += `<polyline points="${path.map(([a, b]) => { see(a * G, b * G); return `${r(a * G)},${r(b * G)}`; }).join(" ")}"/>`;
    ends.push(path[0], path[path.length - 1]); path.slice(1).forEach((b, k) => segs.push([path[k], b]));
  }
  // Chấm nối: từ 3 đầu trở lên gặp nhau, hoặc một đầu chạm giữa dây khác
  const cnt = new Map<string, number>(); for (const e of ends) cnt.set(e.join(), (cnt.get(e.join()) ?? 0) + 1);
  for (const [k, c] of cnt) { const [a, b] = k.split(",").map(Number);
    const mid = segs.filter(([s, e]) => (s[0] === e[0] && s[0] === a && b > Math.min(s[1], e[1]) && b < Math.max(s[1], e[1])) || (s[1] === e[1] && s[1] === b && a > Math.min(s[0], e[0]) && a < Math.max(s[0], e[0]))).length;
    if (c + mid * 2 >= 3) o += `<circle cx="${r(a * G)}" cy="${r(b * G)}" r="3.4" class="solid"/>`; }
  const pad = 12, [a, b, c, e] = box; if (!Number.isFinite(a)) fail("mạch chưa có linh kiện nào");
  return svg(c - a + pad * 2, e - b + pad * 2, String(d.caption ?? "Sơ đồ mạch"), `<g class="sch" transform="translate(${r(pad - a)} ${r(pad - b)})">${o}<g class="lbl">${labels}</g></g>`);
}

// ───────── Sơ đồ nối dây giữa các mô-đun (ESP32 ↔ cảm biến…) ─────────
type Mod = { id: string; name: string; sub?: string; col?: number; left?: string[]; right?: string[] };
export function wiring(d: Record<string, unknown>) {
  const mods = list<Mod>(d.modules, "modules", 30), links = list<string[]>(d.links, "links", 120), cols: Mod[][] = [];
  mods.forEach((m, i) => { const c = num(m.col ?? i, `modules[${i}].col`); (cols[c] ??= []).push(m); });
  const PH = 22, GAP = 110, pos = new Map<string, { x: number; y: number; dir: number }>(); let x = 10, H = 0, o = "", wiresOut = "";
  const wOf = (m: Mod) => Math.max(120, width(m.name, 14) + 24, width(m.sub ?? "", 12) + 24, Math.max(0, ...(m.left ?? []).map((p) => width(p, 12))) + Math.max(0, ...(m.right ?? []).map((p) => width(p, 12))) + 44);
  const hOf = (m: Mod) => 44 + (m.sub ? 14 : 0) + Math.max((m.left ?? []).length, (m.right ?? []).length, 1) * PH;
  const colH = cols.filter(Boolean).map((c) => c.reduce((s, m) => s + hOf(m) + 24, -24)), maxH = Math.max(...colH);
  cols.filter(Boolean).forEach((c, ci) => {
    const w = Math.max(...c.map(wOf)); let y = 10 + (maxH - colH[ci]) / 2;
    for (const m of c) {
      const h = hOf(m), top = y + 36 + (m.sub ? 14 : 0);
      o += `<rect x="${r(x)}" y="${r(y)}" width="${r(w)}" height="${r(h)}" rx="6" class="ic"/>${text(x + w / 2, y + 20, m.name, "middle", ' class="ref"')}${m.sub ? text(x + w / 2, y + 35, m.sub, "middle", ' class="tick"') : ""}`;
      const pins = (ps: string[] | undefined, side: number) => (ps ?? []).forEach((p, i) => {
        const px = side < 0 ? x : x + w, py = top + i * PH + 8; const key = `${m.id}.${p}`; if (!pos.has(key)) pos.set(key, { x: px, y: py, dir: side });
        o += `<rect x="${r(px - 4)}" y="${r(py - 4)}" width="8" height="8" class="pad"/>${text(px - side * 10, py + 4, p, side < 0 ? "start" : "end", ' class="pin"')}`; });
      pins(m.left, -1); pins(m.right, 1); y += h + 24; H = Math.max(H, y - 24);
    }
    x += w + GAP;
  });
  const NAMED: Record<string, string> = { VCC: "var(--c2)", "3V3": "var(--c2)", "5V": "var(--c2)", GND: "currentColor" };
  links.forEach((l, i) => {
    const [a, b] = [pos.get(l?.[0]), pos.get(l?.[1])]; if (!a || !b) return fail(`links[${i}]: không thấy chân "${!a ? l?.[0] : l?.[1]}" (viết dạng "id.tênchân")`);
    const k = Math.max(46, Math.abs(b.x - a.x) * 0.5), pin = l[0].split(".").slice(1).join(".");
    wiresOut += `<path d="M${r(a.x)} ${r(a.y)}C${r(a.x + a.dir * k)} ${r(a.y)} ${r(b.x + b.dir * k)} ${r(b.y)} ${r(b.x)} ${r(b.y)}" fill="none" stroke="${NAMED[pin] ?? NAMED[l[1].split(".").pop()!] ?? [color(0), color(2), color(3), color(4), color(5)][i % 5]}" stroke-width="2.2"><title>${esc(`${l[0]} → ${l[1]}${l[2] ? `: ${l[2]}` : ""}`)}</title></path>`;
  });
  return svg(x - GAP + 10, H + 12, String(d.caption ?? "Sơ đồ nối dây"), `<g class="wir">${wiresOut}${o}</g>`);
}

// ───────── Bo mạch in (đơn vị mm) ─────────
type Pad = { at: P; size?: P; d?: number; hole?: number; label?: string; layer?: string };
export function pcb(d: Record<string, unknown>) {
  const [w, h] = pt(d.size, "size"); if (w <= 0 || h <= 0 || w > 400 || h > 400) fail("size của bo phải từ 0 đến 400 mm");
  const k = Math.min(16, 640 / w), m = 26, X = (v: number) => r(m + v * k), Y = (v: number) => r(m + v * k);
  type Tr = { path: P[]; w?: number; layer?: string }; type Zn = { points: P[]; layer?: string }; type Sk = { rect?: number[]; circle?: number[]; label?: string; at?: P };
  const lay = (s?: string) => (s === "bottom" ? "cu-b" : "cu-t"); let o = `<rect x="${m}" y="${m}" width="${r(w * k)}" height="${r(h * k)}" rx="${r(num(d.radius ?? 1, "radius") * k)}" class="board"/>`;
  const pl = (p: P[], n: string) => list<P>(p, n).map((q) => { const [a, b] = pt(q, n); return `${X(a)},${Y(b)}`; }).join(" ");
  for (const z of list<Zn>(d.zones ?? [], "zones")) o += `<polygon points="${pl(z.points, "zones.points")}" class="zone ${lay(z.layer)}"/>`;
  const tr = list<Tr>(d.traces ?? [], "traces", 1000).map((t) => [t.layer, `<polyline points="${pl(t.path, "traces.path")}" class="tr ${lay(t.layer)}" stroke-width="${r(num(t.w ?? 0.3, "traces.w") * k)}"/>`] as const);
  o += tr.filter((t) => t[0] === "bottom").map((t) => t[1]).join("") + tr.filter((t) => t[0] !== "bottom").map((t) => t[1]).join("");
  for (const p of list<Pad>(d.pads ?? [], "pads", 600)) {
    const [a, b] = pt(p.at, "pads.at");
    if (p.d) o += `<circle cx="${X(a)}" cy="${Y(b)}" r="${r((num(p.d, "pads.d") * k) / 2)}" class="pd"/>`; else { const [pw, ph] = pt(p.size, "pads.size"); o += `<rect x="${X(a - pw / 2)}" y="${Y(b - ph / 2)}" width="${r(pw * k)}" height="${r(ph * k)}" rx="1.5" class="pd"/>`; }
    if (p.hole) o += `<circle cx="${X(a)}" cy="${Y(b)}" r="${r((p.hole * k) / 2)}" class="hole"/>`;
    if (p.label) o += text(m + a * k, m + b * k - ((p.d ?? p.size?.[1] ?? 1) * k) / 2 - 3, p.label, "middle", ' class="silk-t"');
  }
  for (const v of list<{ at: P; d?: number; hole?: number }>(d.vias ?? [], "vias", 600)) { const [a, b] = pt(v.at, "vias.at"); o += `<circle cx="${X(a)}" cy="${Y(b)}" r="${r(((v.d ?? 0.6) * k) / 2)}" class="pd"/><circle cx="${X(a)}" cy="${Y(b)}" r="${r(((v.hole ?? 0.3) * k) / 2)}" class="hole"/>`; }
  for (const q of list<{ at: P; d: number }>(d.holes ?? [], "holes")) { const [a, b] = pt(q.at, "holes.at"); o += `<circle cx="${X(a)}" cy="${Y(b)}" r="${r((num(q.d, "holes.d") * k) / 2)}" class="hole edge"/>`; }
  for (const s of list<Sk>(d.silk ?? [], "silk")) {
    if (s.rect) { const [a, b, c, e] = s.rect.map((v) => num(v, "silk.rect")); o += `<rect x="${X(a)}" y="${Y(b)}" width="${r(c * k)}" height="${r(e * k)}" class="silk"/>`; if (s.label) o += text(m + (a + c / 2) * k, m + (b + e / 2) * k + 4, s.label, "middle", ' class="silk-t"'); }
    else if (s.circle) { const [a, b, c] = s.circle.map((v) => num(v, "silk.circle")); o += `<circle cx="${X(a)}" cy="${Y(b)}" r="${r(c * k)}" class="silk"/>`; if (s.label) o += text(m + a * k, m + b * k + 4, s.label, "middle", ' class="silk-t"'); }
    else if (s.at) { const [a, b] = pt(s.at, "silk.at"); o += text(m + a * k, m + b * k, s.label, "start", ' class="silk-t"'); }
  }
  o += text(m + (w * k) / 2, m + h * k + 18, `${w} mm`, "middle", ' class="tick"') + text(0, 0, `${h} mm`, "middle", ` class="tick" transform="translate(14 ${r(m + (h * k) / 2)}) rotate(-90)"`);
  return svg(w * k + m * 2, h * k + m * 2, String(d.caption ?? "Bo mạch"), `<g class="pcb">${o}</g>`);
}

// ───────── Giản đồ xung. wave: 0 1 mức; p xung nhịp; = dữ liệu; x không xác định; z trở kháng cao; . giữ ─────────
export function timing(d: Record<string, unknown>) {
  const sig = list<{ name: string; wave: string; data?: string[] }>(d.signals, "signals", 24); const n = Math.max(...sig.map((s) => String(s.wave ?? "").length)); if (!n) fail("signals.wave đang trống");
  const L = 16 + Math.max(...sig.map((s) => width(String(s.name ?? ""), 13))), cw = Math.min(44, Math.max(20, 600 / n)), R = 40, T = 22; let o = "";
  for (let i = 0; i <= n; i++) o += `<path class="grid" d="M${r(L + i * cw)} ${T - 6}V${T + sig.length * R}"/>`;
  sig.forEach((s, row) => {
    const hi = T + row * R + 4, lo = hi + 22, mid = hi + 11; let prev = "", path = "", di = 0; o += text(L - 8, mid + 4, s.name, "end", ' class="ref"');
    const w = String(s.wave), y = (c: string) => (c === "1" ? hi : c === "0" ? lo : mid);
    for (let i = 0; i < w.length; i++) {
      const c = w[i] === "." ? prev : w[i], x = L + i * cw; if (!"01p=xz".includes(c) || !c) fail(`wave của "${s.name}" có ký tự lạ "${w[i]}"`);
      if (c === "p") path += `M${r(x)} ${lo}V${hi}H${r(x + cw / 2)}V${lo}H${r(x + cw)}`;
      else if (c === "=" || c === "x") { if (w[i] !== ".") { let e = i + 1; while (w[e] === ".") e++; const x2 = L + e * cw; o += `<path class="${c === "x" ? "unk" : "bus"}" d="M${r(x)} ${mid}L${r(x + 4)} ${hi}H${r(x2 - 4)}L${r(x2)} ${mid}L${r(x2 - 4)} ${lo}H${r(x + 4)}Z"/>`; if (c === "=") o += text((x + x2) / 2, mid + 4, s.data?.[di++] ?? "", "middle", ' class="pin"'); } }
      else path += `${prev && "01z".includes(prev) && prev !== c ? `M${r(x)} ${y(prev)}V${y(c)}` : `M${r(x)} ${y(c)}`}H${r(x + cw)}`;
      prev = c;
    }
    o += `<path class="wave" d="${path || "M0 0"}"/>`;
  });
  if (d.unit) o += text(L + (n * cw) / 2, T + sig.length * R + 16, d.unit, "middle", ' class="tick"');
  return svg(L + n * cw + 10, T + sig.length * R + 24, String(d.caption ?? "Giản đồ xung"), o);
}

// ───────── Sơ đồ khối / lưu đồ / con đường sinh hoá: tự xếp lớp ─────────
export function flow(d: Record<string, unknown>) {
  type N = { id: string; text: string; shape?: string }; const nodes = list<N>(d.nodes, "nodes", 60), edges = list<string[]>(d.edges ?? [], "edges", 120), lr = d.dir !== "TB";
  const id = new Map(nodes.map((n, i) => [n.id, i])); const E = edges.map((e, i) => { const a = id.get(e[0]), b = id.get(e[1]); return a === undefined || b === undefined ? fail(`edges[${i}]: không thấy nút "${a === undefined ? e[0] : e[1]}"`) : ([a, b, e[2]] as const); });
  // Cạnh lùi (theo thứ tự khai báo) không tính khi xếp lớp → vòng lặp vẫn vẽ được
  const rank = nodes.map(() => 0); for (let k = 0; k < nodes.length; k++) for (const [a, b] of E) if (a < b) rank[b] = Math.max(rank[b], rank[a] + 1);
  const lines = nodes.map((n) => String(n.text ?? n.id).split("\n")), W = lines.map((l, i) => Math.max(72, Math.max(...l.map((s) => width(s, 13))) + (nodes[i].shape === "diamond" ? 60 : 26))), H = lines.map((l, i) => l.length * 17 + (nodes[i].shape === "diamond" ? 40 : 22));
  const layers: number[][] = []; rank.forEach((k, i) => (layers[k] ??= []).push(i));
  const major = (i: number) => (lr ? W[i] : H[i]), minor = (i: number) => (lr ? H[i] : W[i]), size = layers.map((l) => l.reduce((s, i) => s + minor(i) + 26, -26)), full = Math.max(...size);
  const cx: number[] = [], cy: number[] = []; let at = 12; const elab = Math.max(0, ...E.map((e) => width(e[2] ?? "", 12)));
  layers.forEach((l, k) => { const mw = Math.max(...l.map(major)); let q = 30 + (full - size[k]) / 2; for (const i of l) { const c = q + minor(i) / 2; cx[i] = lr ? at + mw / 2 : c; cy[i] = lr ? c : at + mw / 2; q += minor(i) + 26; } at += mw + (lr ? Math.max(48, elab + 26) : 52); });
  const TW = lr ? at - Math.max(48, elab + 26) + 12 : full + 60, TH = lr ? full + 60 : at - 40; let o = "";
  const back = E.filter(([a, b]) => rank[b] <= rank[a]).length;
  for (const [a, b, lb] of E) {
    let path: string, tx: number, ty: number;
    if (rank[b] > rank[a]) { const s: P = lr ? [cx[a] + W[a] / 2, cy[a]] : [cx[a], cy[a] + H[a] / 2], e: P = lr ? [cx[b] - W[b] / 2 - 2, cy[b]] : [cx[b], cy[b] - H[b] / 2 - 2], mx = (s[0] + e[0]) / 2, my = (s[1] + e[1]) / 2; path = lr ? `M${r(s[0])} ${r(s[1])}H${r(mx)}V${r(e[1])}H${r(e[0])}` : `M${r(s[0])} ${r(s[1])}V${r(my)}H${r(e[0])}V${r(e[1])}`; tx = lr ? mx : (s[0] + e[0]) / 2 + (s[0] === e[0] ? 6 + width(lb ?? "", 12) / 2 : 0); ty = lr ? e[1] - 6 : my - 5; }
    else { const s: P = lr ? [cx[a], cy[a] + H[a] / 2] : [cx[a] + W[a] / 2, cy[a]], e: P = lr ? [cx[b], cy[b] + H[b] / 2 + 2] : [cx[b] + W[b] / 2 + 2, cy[b]], far = lr ? TH - 14 : TW - 10; path = lr ? `M${r(s[0])} ${r(s[1])}V${r(far)}H${r(e[0])}V${r(e[1])}` : `M${r(s[0])} ${r(s[1])}H${r(far)}V${r(e[1])}H${r(e[0])}`; tx = lr ? (s[0] + e[0]) / 2 : far - 6; ty = lr ? far - 5 : (s[1] + e[1]) / 2; }
    o += `<path d="${path}" class="edge" marker-end="url(#fa)"/>${lb ? text(tx, ty, lb, "middle", ' class="elab"') : ""}`;
  }
  nodes.forEach((n, i) => { const x = cx[i] - W[i] / 2, y = cy[i] - H[i] / 2; o += n.shape === "diamond" ? `<path class="ic" d="M${r(cx[i])} ${r(y)}L${r(x + W[i])} ${r(cy[i])}L${r(cx[i])} ${r(y + H[i])}L${r(x)} ${r(cy[i])}Z"/>` : `<rect class="ic" x="${r(x)}" y="${r(y)}" width="${r(W[i])}" height="${r(H[i])}" rx="${n.shape === "round" ? r(H[i] / 2) : 4}"/>`; lines[i].forEach((s, k) => { o += text(cx[i], cy[i] + 4.5 + (k - (lines[i].length - 1) / 2) * 17, s); }); });
  return svg(TW + (back && !lr ? 20 : 0), TH, String(d.caption ?? "Sơ đồ"), `<defs><marker id="fa" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" orient="auto"><path d="M0 0L8 4L0 8Z" fill="var(--muted)"/></marker></defs>${o}`);
}

// ───────── Trình tự ADN / ARN / protein ─────────
export function sequence(d: Record<string, unknown>, lang = "vi") {
  const s = String(d.seq ?? "").toUpperCase().replace(/[\s\d]/g, ""), kind = String(d.type ?? "dna"), from = num(d.from ?? 1, "from");
  const ok = { dna: /^[ACGTRYSWKMBDHVN-]+$/, rna: /^[ACGURYSWKMBDHVN-]+$/, protein: /^[A-Z*-]+$/ }[kind] ?? fail('type phải là "dna", "rna" hoặc "protein"');
  if (!ok.test(s) || s.length > 6000) fail(`trình tự trống, quá 6000 ký tự hoặc có ký tự không hợp lệ với ${kind}`);
  const marks = list<{ from: number; to: number; label?: string }>(d.marks ?? [], "marks", 20), hit = (p: number) => marks.findIndex((m) => p >= m.from && p <= m.to);
  let o = ""; for (let i = 0; i < s.length; i += 60) { o += `<div><span class="n">${from + i}</span>`; for (let j = i; j < Math.min(i + 60, s.length); j += 10) { o += "<span>"; for (let k = j; k < Math.min(j + 10, s.length); k++) { const h = hit(from + k); o += h >= 0 ? `<mark style="--m:${color(h)}">${s[k]}</mark>` : s[k]; } o += "</span> "; } o += "</div>"; }
  const gc = kind === "protein" ? "" : ` · GC ${r(((s.match(/[GC]/g)?.length ?? 0) / s.replace(/-/g, "").length) * 100).replace(".", lang === "vi" ? "," : ".")}%`;
  return `<div class="fig-scroll seq" role="img" aria-label="${esc(d.caption ?? "Trình tự")}">${o}</div><p class="seq-info">${s.length} ${kind === "protein" ? "aa" : "nt"}${gc}${marks.map((m, i) => (m.label ? ` · <mark style="--m:${color(i)}">${esc(m.label)}</mark> ${m.from}–${m.to}` : "")).join("")}</p>`;
}

/** Cấu trúc phân tử từ SMILES: trình duyệt vẽ (app/components/site/Molecules.tsx); không có JS thì vẫn đọc được chuỗi */
export function molecule(d: Record<string, unknown>) {
  const s = String(d.smiles ?? ""); if (!s || s.length > 600 || /[\s<>"]/.test(s)) fail('thiếu "smiles" hoặc chuỗi không hợp lệ');
  return `<div class="mol" data-smiles="${esc(s)}"><code>${esc(s)}</code></div>`;
}
export const FIGURES: Record<string, (d: Record<string, unknown>, lang?: string) => string> = { chart, circuit, wiring, pcb, timing, flow, sequence, molecule };
