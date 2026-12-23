#!/usr/bin/env node
// Công cụ cho bài khoa học (dùng bởi skill .claude/skills/khoa-hoc). Chạy không tham số để xem hướng dẫn.
// Token lấy từ biến môi trường BC_API_TOKEN, không bao giờ in ra.
import { readFileSync, writeFileSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { join, resolve, dirname, basename } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), ".."), SITE = (process.env.BC_SITE ?? "https://baocuongutm.dev").replace(/\/$/, "");
const [cmd, ...rest] = process.argv.slice(2), flag = (n) => rest.includes(`--${n}`), args = rest.filter((a) => !a.startsWith("--"));
const die = (m) => { console.error(`Lỗi: ${m}`); process.exit(1); };
const UA = { "User-Agent": "khoa-hoc-tool/1.0" };
const get = (u, o = {}) => fetch(u, { ...o, headers: { ...UA, ...o.headers }, redirect: "follow", signal: AbortSignal.timeout(25_000) });

/** Dùng đúng bộ dựng của trang, nên kiểm trên máy và trên web cho cùng kết quả */
async function lib() {
  const dir = mkdtempSync(join(tmpdir(), "bc-kh-")), out = join(dir, "lib.mjs");
  try {
    await build({ stdin: { contents: 'export * from "./app/lib/paper"; export { DISCIPLINES } from "./app/lib/fields";', resolveDir: ROOT, loader: "ts" }, bundle: true, format: "esm", platform: "node", outfile: out, logLevel: "error", define: { "import.meta.env.PROD": "true", "import.meta.env.DEV": "false" }, alias: { "~": join(ROOT, "app") } });
    return await import(pathToFileURL(out).href);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
function readPaper(dir) {
  const d = resolve(dir ?? "."), f = join(d, "bai.json"); if (!existsSync(f)) die(`không thấy ${f}`);
  const meta = JSON.parse(readFileSync(f, "utf8"));
  const trs = ["vi", "en"].filter((l) => meta[l]).map((lang) => ({ lang, ...meta[lang], body: readFileSync(join(d, `${lang}.md`), "utf8") }));
  if (!trs.length) die('bai.json cần ít nhất một bản "vi" hoặc "en"');
  return { d, meta, trs };
}
async function api(method, path, body) {
  const token = process.env.BC_API_TOKEN; if (!token) die("chưa đặt biến môi trường BC_API_TOKEN (tạo ở Quản trị → Cài đặt → API, phạm vi content:read, content:write, media:write)");
  const form = body instanceof FormData;
  const r = await fetch(SITE + path, { method, headers: { ...UA, Authorization: `Bearer ${token}`, ...(form || !body ? {} : { "Content-Type": "application/json" }) }, body: form ? body : body && JSON.stringify(body), signal: AbortSignal.timeout(60_000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { for (const i of j.issues ?? []) console.error(`  ${i.lang ?? ""} ${i.level ?? ""} ${i.text ?? `${(i.path ?? []).join(".")}: ${i.message}`}`); die(`${method} ${path} → ${r.status} ${j.error ?? ""}`); }
  return j;
}
const norm = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter((w) => w.length > 2);
const similar = (a, b) => { const A = new Set(norm(a)), B = norm(b); return B.length ? B.filter((w) => A.has(w)).length / Math.max(A.size, B.length) : 0; };
const name = (a) => (a.family ? `${(a.given ?? "").split(/[\s-]+/).filter(Boolean).map((x) => `${x[0]}.`).join(" ")} ${a.family}`.trim() : a.literal ?? a.name);
async function csl(doi) {
  const r = await get(`https://doi.org/${encodeURI(doi)}`, { headers: { Accept: "application/vnd.citationstyles.csl+json" } });
  if (!r.ok) return null; const x = await r.json().catch(() => null); if (!x) return null;
  const one = (v) => (Array.isArray(v) ? v[0] : v);
  return { id: `${(x.author?.[0]?.family ?? "nguon").toLowerCase().normalize("NFD").replace(/[^a-z]/g, "")}${x.issued?.["date-parts"]?.[0]?.[0] ?? ""}`, type: x.type, authors: (x.author ?? []).map(name).filter(Boolean), year: x.issued?.["date-parts"]?.[0]?.[0], title: one(x.title), container: one(x["container-title"]) || undefined, publisher: x.publisher, volume: x.volume, issue: x.issue, pages: x.page, doi };
}

const COMMANDS = {
  /** Tìm tài liệu có DOI ở Crossref và OpenAlex */
  async tim() {
    const q = args.join(" "); if (!q) die('cần từ khoá, ví dụ: tim "coffee extraction particle size"');
    const [cr, oa] = await Promise.all([
      get(`https://api.crossref.org/works?rows=10&select=DOI,title,author,issued,container-title,is-referenced-by-count&query.bibliographic=${encodeURIComponent(q)}`).then((r) => r.json()).catch(() => null),
      get(`https://api.openalex.org/works?per-page=10&search=${encodeURIComponent(q)}`).then((r) => r.json()).catch(() => null)]);
    const seen = new Map();
    for (const w of cr?.message?.items ?? []) seen.set(w.DOI.toLowerCase(), { t: w.title?.[0], y: w.issued?.["date-parts"]?.[0]?.[0], c: w["container-title"]?.[0], n: w["is-referenced-by-count"] });
    for (const w of oa?.results ?? []) if (w.doi) { const k = w.doi.replace("https://doi.org/", "").toLowerCase(); seen.set(k, { t: w.title, y: w.publication_year, c: w.primary_location?.source?.display_name, n: w.cited_by_count, pdf: w.open_access?.oa_url }); }
    if (!seen.size) die("không tìm được tài liệu nào (kiểm lại mạng hoặc từ khoá)");
    for (const [doi, w] of seen) console.log(`${doi}\n  ${w.t} (${w.y ?? "?"}). ${w.c ?? ""}. Được trích ${w.n ?? 0} lần.${w.pdf ? `\n  Đọc miễn phí: ${w.pdf}` : ""}`);
    console.log("\nChỉ trích tài liệu bạn đã mở và đọc đúng đoạn cần dùng.");
  },
  /** DOI → mục refs đúng định dạng */
  async doi() { if (!args.length) die("cần ít nhất một DOI"); const o = await Promise.all(args.map(csl)); o.forEach((x, i) => x || console.error(`Không tra được DOI ${args[i]}`)); console.log(JSON.stringify(o.filter(Boolean), null, 2)); if (o.some((x) => !x)) process.exitCode = 1; },
  /** Kiểm chuẩn + đối chiếu từng nguồn: DOI có thật và đúng tên, đường dẫn còn mở được */
  async kiem() {
    const { meta, trs } = readPaper(args[0]), L = await lib(); let errors = 0; const refs = new Map();
    for (const t of trs) { const n = L.paperWords(t.body); if (n < L.PAPER_MIN_WORDS) { errors++; console.log(`LỖI  ${t.lang}: bài có ${n} từ, cần từ ${L.PAPER_MIN_WORDS} (không tính hình, công thức, tài liệu tham khảo)`); } }
    for (const t of trs) for (const i of L.checkPaper(t, meta.paper ?? {}, t.lang)) { console.log(`${t.lang} ${i.level === "error" ? "LỖI " : "nên sửa"} ${i.text}`); if (i.level === "error") errors++; }
    for (const t of trs) for (const x of L.renderPaper(t.body, t.lang).refs) refs.set(x.doi ?? x.url, x);
    if (!flag("khong-mang")) await Promise.all([...refs.values()].map(async (x) => {
      try {
        if (x.doi) {
          const real = await csl(x.doi);
          if (!real) { errors++; return console.log(`LỖI  Nguồn "${x.id}": DOI ${x.doi} không tồn tại`); }
          const s = similar(real.title, x.title); if (s < 0.6) { errors++; return console.log(`LỖI  Nguồn "${x.id}": DOI này là bài "${real.title}", không khớp tên đã ghi`); }
          if (real.year && x.year && Math.abs(real.year - Number(x.year)) > 1) { errors++; return console.log(`LỖI  Nguồn "${x.id}": năm ghi ${x.year}, hồ sơ DOI là ${real.year}`); }
        } else if (x.url) {
          const r = await get(x.url, { headers: { "User-Agent": "Mozilla/5.0" } }); await r.body?.cancel();
          if (r.status === 404 || r.status === 410) { errors++; return console.log(`LỖI  Nguồn "${x.id}": đường dẫn không còn (${r.status})`); }
          if (!r.ok) return console.log(`nên sửa Nguồn "${x.id}": trang trả ${r.status}, mở tay để kiểm`);
        }
        console.log(`đạt  Nguồn "${x.id}"`);
      } catch (e) { console.log(`nên sửa Nguồn "${x.id}": chưa kiểm được (${e.name})`); }
    }));
    console.log(errors ? `\n${errors} lỗi, chưa đăng được.` : "\nĐạt chuẩn."); if (errors) process.exitCode = 1;
  },
  /** Ảnh bìa bài 1200×630 (hoặc bìa đặc san 1200×1600 với --dac-san), lấy một hình trong bài làm hoạ tiết */
  async bia() {
    const { d, meta, trs } = readPaper(args[0]), L = await lib(), t = trs[0], tall = flag("dac-san"), c = meta.bia ?? {};
    const { default: sharp } = await import("sharp"); const x = (s) => String(s).replace(/[&<>"]/g, (k) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[k]);
    const [W, H] = tall ? [1200, 1600] : [1200, 630], bg = c.nen ?? "#10201c", ink = "#f3f1ea", hot = c.nhan ?? "#f0a24a";
    const svgs = [...L.renderPaper(t.body, t.lang).html.matchAll(/<svg viewBox="0 0 ([\d.]+) ([\d.]+)"[^>]*>([\s\S]*?)<\/svg>/g)].filter((m) => Number(m[1]) > 100), pic = svgs[(c.hinh ?? 1) - 1];
    // Cỡ chữ và số dòng theo độ dài tên bài
    const title = c.ten ?? t.title, wide = !tall && pic && Number(pic[1]) / Number(pic[2]) > 1.7, tw = tall || wide || !pic ? 1040 : 560; let size = tall ? 104 : wide ? 60 : 66, lines;
    for (;; size -= 4) { const max = Math.floor(tw / (size * 0.585)); lines = []; for (const w of title.split(/\s+/)) { const last = lines.at(-1); if (last != null && `${last} ${w}`.length <= max) lines[lines.length - 1] = `${last} ${w}`; else lines.push(w); } if ((lines.length <= (tall ? 6 : wide ? 2 : 5) && lines.every((l) => l.length <= max)) || size <= 34) break; }
    const css = `text{font-family:Helvetica,Arial,sans-serif;font-size:13px;fill:${ink}}.tick,.elab{font-size:12px;opacity:.75}.pin{font-size:11px}.sch{stroke:${ink};stroke-width:1.8;fill:none;stroke-linecap:round}.sch text{stroke:none}.sch .solid{fill:${ink};stroke:none}.hollow{fill:${bg}}.ic{fill:none;stroke:${ink};stroke-width:1.6}.grid{stroke:${ink};opacity:.16;fill:none}.axis,.edge{stroke:${ink};opacity:.7;fill:none}.err{stroke:${ink};fill:none}.wave{stroke:${hot};stroke-width:2;fill:none}.bus,.unk{fill:none;stroke:${ink}}.board{fill:#14513f}.tr{fill:none;stroke-linecap:round}.tr.cu-t{stroke:#e0913f}.tr.cu-b{stroke:#5aa3e8}.zone{opacity:.35;fill:#e0913f}.pd,.pad{fill:#d9c27a}.hole{fill:${bg}}.silk{fill:none;stroke:#fff}.silk-t{fill:#fff;font-size:10px}`;
    let art = "";
    if (pic) { const [pw, ph] = [Number(pic[1]), Number(pic[2])], box = tall ? [80, 830, 1040, 600] : wide ? [80, 272, 1040, 270] : [660, 70, 480, 440], k = Math.min(box[2] / pw, box[3] / ph);
      art = `<g transform="translate(${box[0] + (box[2] - pw * k) / 2} ${box[1] + (box[3] - ph * k) / 2}) scale(${k})" color="${ink}">${pic[3].replace(/var\(--c(\d)\)/g, (_, n) => [hot, "#7fc8a9", "#8ab4f8", "#e6857a", "#d7c46a", "#b9b3a6"][n - 1]).replace(/var\(--muted\)/g, ink)}</g>`; }
    const y0 = tall ? 260 : wide ? 112 : 150, field = L.DISCIPLINES.find((f) => f.slug === meta.discipline)?.name.vi ?? "Khoa học & Công nghệ Ứng dụng";
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><style>${css}</style><rect width="${W}" height="${H}" fill="${bg}"/>${art}
      <text x="80" y="${tall ? 130 : 88}" style="font-size:${tall ? 34 : 24}px;fill:${hot}">${x(c.dong_dau ?? field)}</text>
      ${lines.map((l, i) => `<text x="80" y="${y0 + size * 0.8 + i * size * 1.14}" style="font-family:Georgia,serif;font-weight:700;font-size:${size}px">${x(l)}</text>`).join("")}
      <text x="80" y="${H - (tall ? 90 : 62)}" style="font-size:${tall ? 32 : 23}px">Trần Bảo Cường</text><text x="${W - 80}" y="${H - (tall ? 90 : 62)}" text-anchor="end" style="font-size:${tall ? 32 : 23}px;opacity:.75">baocuongutm.dev</text></svg>`;
    const out = join(d, tall ? "bia-dac-san.jpg" : "bia.jpg"); await sharp(Buffer.from(svg)).jpeg({ quality: 88, mozjpeg: true }).toFile(out); console.log(`Đã tạo ${out}. Mở xem lại trước khi dùng.`);
  },
  /** Tải một ảnh lên thư viện: anh <tệp> "mô tả" → in id và đường dẫn */
  async anh() { const [f, alt] = args; if (!f || !alt) die('cần: anh <tệp> "mô tả ảnh"'); const m = await upload(f, alt); console.log(JSON.stringify({ id: m.id, url: m.url })); },
  /** Danh sách đặc san; tạo/sửa: dac-san <tệp.json> */
  async "dac-san"() {
    if (args[0]) { const b = JSON.parse(readFileSync(args[0], "utf8")); const s = await api("POST", "/api/v1/series", b); return console.log(`Đã lưu đặc san số ${s.issue}: ${SITE}/khoa-hoc/${s.slug} (${s.status})`); }
    for (const s of (await api("GET", "/api/v1/series")).items) console.log(`${s.issue}. ${s.slug} [${s.status}] ${s.title.vi ?? s.title.en}, ${s.n} bài, ${s.discipline}`);
  },
  /** Gửi bài: mặc định là bản nháp; --dang mới đăng công khai */
  async gui() {
    await COMMANDS.kiem(); if (process.exitCode) return;
    const { d, meta, trs } = readPaper(args[0]), f = join(d, "bai.json"); let cover = meta.cover_media;
    if (!cover && existsSync(join(d, "bia.jpg"))) cover = (await upload(join(d, "bia.jpg"), meta.cover_alt ?? `Bìa bài: ${trs[0].title}`)).id;
    const save = (o) => { Object.assign(meta, o); writeFileSync(f, `${JSON.stringify(meta, null, 2)}\n`); }; if (cover !== meta.cover_media) save({ cover_media: cover });
    const p = await api(meta.id ? "PATCH" : "POST", meta.id ? `/api/v1/posts/${meta.id}` : "/api/v1/posts", { type: "post", status: flag("dang") ? "published" : "draft", cover_media: cover, tags: meta.tags, series: meta.series, series_no: meta.series_no, paper: meta.paper, translations: trs });
    if (!meta.id) save({ id: p.id });
    console.log(`${p.status === "published" ? "Đã đăng" : `Đã lưu (${p.status})`}: ${p.status === "published" ? `${SITE}/blog/${p.translations[0].slug}` : `${SITE}/admin/posts/${p.id}`}`);
  },
};
async function upload(file, alt) {
  const type = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" }[file.split(".").pop().toLowerCase()] ?? die("chỉ nhận jpg, png, webp");
  const fd = new FormData(); fd.set("file", new Blob([readFileSync(file)], { type }), basename(file)); fd.set("alt", alt); fd.set("ai", "0");
  const r = await api("POST", "/api/admin/media", fd); return r.item ?? r.items?.[0] ?? r;
}
if (!COMMANDS[cmd]) { console.log(`Cách dùng: node scripts/khoa-hoc.mjs <lệnh>
  tim "từ khoá"            tìm tài liệu có DOI (Crossref, OpenAlex)
  doi <doi> [doi…]         lấy mục refs từ DOI
  kiem <thư mục bài>       kiểm chuẩn và đối chiếu từng nguồn
  bia <thư mục> [--dac-san] tạo ảnh bìa
  anh <tệp> "mô tả"        tải ảnh lên thư viện
  dac-san [tệp.json]       xem danh sách, hoặc tạo/sửa đặc san
  gui <thư mục> [--dang]   gửi bản nháp; --dang để đăng công khai
Biến môi trường: BC_API_TOKEN (bắt buộc với anh, dac-san, gui), BC_SITE (mặc định ${SITE})`); process.exit(cmd ? 1 : 0); }
await COMMANDS[cmd]();
