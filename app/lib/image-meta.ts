// Làm sạch & gắn thuộc tính ảnh trước khi lưu lên R2 (chạy được cả trong Worker lẫn Node).
//  • Bỏ mọi siêu dữ liệu cũ: EXIF (GPS, máy chụp), XMP, IPTC, C2PA/JUMBF (dấu "tạo bởi AI"), chú thích, tEXt…
//  • Gắn lại thuộc tính chuẩn IPTC/XMP mà Google Hình ảnh đọc: tiêu đề, mô tả, alt, tác giả, Credit, bản quyền,
//    trang điều khoản (Web Statement), Licensor URL, từ khoá. JPEG có thêm EXIF tối thiểu (giữ Orientation).
//  • Không giải mã lại ảnh → không giảm chất lượng, chỉ thay phần đầu tệp.
// Không dùng cú pháp TS cần biên dịch (enum, …) để Node chạy thẳng tệp này trong scripts/.

export type ImageMeta = {
  title: string;
  description?: string;
  alt?: string;
  creator: string;
  credit?: string;
  copyright?: string;
  keywords?: string[];
  url: string; // trang của tác giả / điều khoản sử dụng
  lang?: string;
};

const te = new TextEncoder();
const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function concat(parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

export function xmpPacket(m: ImageMeta) {
  const lang = m.lang ?? "vi";
  const alt = (v: string) => `<rdf:Alt><rdf:li xml:lang="x-default">${xml(v)}</rdf:li><rdf:li xml:lang="${lang}">${xml(v)}</rdf:li></rdf:Alt>`;
  const desc = m.description || m.alt || m.title;
  const rights = m.copyright ?? `© ${new Date().getFullYear()} ${m.creator}`;
  const kw = (m.keywords ?? []).filter(Boolean);
  return `<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description rdf:about=""
 xmlns:dc="http://purl.org/dc/elements/1.1/"
 xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/"
 xmlns:xmpRights="http://ns.adobe.com/xap/1.0/rights/"
 xmlns:Iptc4xmpCore="http://iptc.org/std/Iptc4xmpCore/1.0/xmlns/"
 xmlns:plus="http://ns.useplus.org/ldf/xmp/1.0/"
 photoshop:Headline="${xml(m.title)}" photoshop:Credit="${xml(m.credit ?? m.creator)}" photoshop:Source="${xml(m.url)}"
 xmpRights:Marked="True" xmpRights:WebStatement="${xml(m.url)}">
<dc:title>${alt(m.title)}</dc:title>
<dc:description>${alt(desc)}</dc:description>
<dc:creator><rdf:Seq><rdf:li>${xml(m.creator)}</rdf:li></rdf:Seq></dc:creator>
<dc:rights>${alt(rights)}</dc:rights>${kw.length ? `
<dc:subject><rdf:Bag>${kw.map((k) => `<rdf:li>${xml(k)}</rdf:li>`).join("")}</rdf:Bag></dc:subject>` : ""}
<Iptc4xmpCore:AltTextAccessibility>${alt(m.alt || m.title)}</Iptc4xmpCore:AltTextAccessibility>
<Iptc4xmpCore:CreatorContactInfo rdf:parseType="Resource"><Iptc4xmpCore:CiUrlWork>${xml(m.url)}</Iptc4xmpCore:CiUrlWork></Iptc4xmpCore:CreatorContactInfo>
<plus:Licensor><rdf:Seq><rdf:li rdf:parseType="Resource"><plus:LicensorName>${xml(m.creator)}</plus:LicensorName><plus:LicensorURL>${xml(m.url)}</plus:LicensorURL></rdf:li></rdf:Seq></plus:Licensor>
</rdf:Description></rdf:RDF></x:xmpmeta>
<?xpacket end="w"?>`;
}

// ───────── JPEG ─────────
const XMP_NS = te.encode("http://ns.adobe.com/xap/1.0/\0");

/** EXIF IFD0 tối thiểu: ImageDescription, Artist, Copyright (+ Orientation nếu ảnh gốc có). Big-endian. */
function exifSegment(m: ImageMeta, orientation: number | null) {
  type E = { tag: number; type: number; count: number; data: Uint8Array };
  const ascii = (tag: number, s: string): E => { const d = concat([te.encode(s), new Uint8Array([0])]); return { tag, type: 2, count: d.length, data: d }; };
  const es: E[] = [ascii(0x010e, m.description || m.alt || m.title), ascii(0x013b, m.creator), ascii(0x8298, m.copyright ?? `© ${new Date().getFullYear()} ${m.creator}`)];
  es.push({ tag: 0x0213, type: 3, count: 1, data: new Uint8Array([0, 1, 0, 0]) }); // YCbCrPositioning = centered (bắt buộc với JPEG)
  if (orientation) es.push({ tag: 0x0112, type: 3, count: 1, data: new Uint8Array([orientation >> 8, orientation & 255, 0, 0]) });
  es.sort((a, b) => a.tag - b.tag);
  const ifdLen = 2 + es.length * 12 + 4;
  let extra = 8 + ifdLen;
  const tiff: number[] = [0x4d, 0x4d, 0, 42, 0, 0, 0, 8, es.length >> 8, es.length & 255];
  const tail: number[] = [];
  for (const e of es) {
    tiff.push(e.tag >> 8, e.tag & 255, 0, e.type, 0, 0, e.count >> 8, e.count & 255);
    if (e.data.length <= 4) tiff.push(...e.data, ...new Array(4 - e.data.length).fill(0));
    else {
      tiff.push(extra >>> 24, (extra >> 16) & 255, (extra >> 8) & 255, extra & 255);
      tail.push(...e.data); if (e.data.length % 2) tail.push(0);
      extra += e.data.length + (e.data.length % 2);
    }
  }
  tiff.push(0, 0, 0, 0, ...tail);
  return concat([te.encode("Exif\0\0"), new Uint8Array(tiff)]);
}

function readOrientation(seg: Uint8Array): number | null {
  // seg = nội dung APP1 bắt đầu bằng "Exif\0\0"
  const t = seg.subarray(6);
  if (t.length < 8) return null;
  const le = t[0] === 0x49;
  const u16 = (o: number) => (le ? t[o] | (t[o + 1] << 8) : (t[o] << 8) | t[o + 1]);
  const u32 = (o: number) => (le ? (t[o] | (t[o + 1] << 8) | (t[o + 2] << 16)) + t[o + 3] * 16777216 : t[o] * 16777216 + ((t[o + 1] << 16) | (t[o + 2] << 8) | t[o + 3]));
  const ifd = u32(4);
  if (ifd + 2 > t.length) return null;
  const n = u16(ifd);
  for (let i = 0; i < n; i++) {
    const o = ifd + 2 + i * 12;
    if (o + 12 > t.length) break;
    if (u16(o) === 0x0112) { const v = u16(o + 8); return v >= 1 && v <= 8 ? v : null; }
  }
  return null;
}

function segment(marker: number, payload: Uint8Array) {
  const len = payload.length + 2;
  if (len > 0xffff) throw new Error("Siêu dữ liệu quá lớn");
  return concat([new Uint8Array([0xff, marker, len >> 8, len & 255]), payload]);
}

const startsWith = (a: Uint8Array, s: string) => { const b = te.encode(s); return a.length >= b.length && b.every((x, i) => a[i] === x); };

function jpeg(src: Uint8Array, m: ImageMeta) {
  const keep: Uint8Array[] = [];
  let orientation: number | null = null;
  let jfif: Uint8Array | null = null;
  let i = 2;
  while (i + 4 <= src.length) {
    if (src[i] !== 0xff) throw new Error("JPEG hỏng");
    const mk = src[i + 1];
    if (mk === 0xff) { i++; continue; }
    if (mk === 0xda) break; // bắt đầu dữ liệu ảnh
    const len = (src[i + 2] << 8) | src[i + 3];
    const seg = src.subarray(i, i + 2 + len);
    const body = seg.subarray(4);
    if (mk === 0xe0 && startsWith(body, "JFIF")) jfif = seg;
    else if (mk === 0xe1 && startsWith(body, "Exif")) orientation ??= readOrientation(body);
    else if ((mk === 0xe2 && startsWith(body, "ICC_PROFILE")) || (mk === 0xee && startsWith(body, "Adobe"))) keep.push(seg); // màu sắc: phải giữ
    else if ((mk >= 0xe0 && mk <= 0xef) || mk === 0xfe) { /* bỏ: EXIF/XMP/IPTC/C2PA/chú thích… */ }
    else keep.push(seg); // bảng lượng tử, Huffman, SOF…
    i += 2 + len;
  }
  return concat([
    new Uint8Array([0xff, 0xd8]),
    ...(jfif ? [jfif] : []),
    segment(0xe1, exifSegment(m, orientation)),
    segment(0xe1, concat([XMP_NS, te.encode(xmpPacket(m))])),
    ...keep,
    src.subarray(i),
  ]);
}

// ───────── PNG ─────────
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b: Uint8Array) { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
const be32 = (n: number) => new Uint8Array([n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255]);
function pngChunk(type: string, data: Uint8Array) {
  const td = concat([te.encode(type), data]);
  return concat([be32(data.length), td, be32(crc32(td))]);
}
const PNG_DROP = new Set(["tEXt", "zTXt", "iTXt", "eXIf", "tIME", "caBX", "c2pa"]);

function png(src: Uint8Array, m: ImageMeta) {
  const out: Uint8Array[] = [src.subarray(0, 8)];
  let i = 8, added = false;
  const dv = new DataView(src.buffer, src.byteOffset, src.byteLength);
  while (i + 8 <= src.length) {
    const len = dv.getUint32(i);
    const type = String.fromCharCode(...src.subarray(i + 4, i + 8));
    const whole = src.subarray(i, i + 12 + len);
    if ((type === "IDAT" || type === "IEND") && !added) {
      out.push(pngChunk("iTXt", concat([te.encode("XML:com.adobe.xmp"), new Uint8Array([0, 0, 0, 0, 0]), te.encode(xmpPacket(m))])));
      added = true;
    }
    if (!PNG_DROP.has(type)) out.push(whole);
    i += 12 + len;
    if (type === "IEND") break;
  }
  return concat(out);
}

// ───────── WebP ─────────
const le32 = (n: number) => new Uint8Array([n & 255, (n >> 8) & 255, (n >> 16) & 255, n >>> 24]);
const le24 = (n: number) => new Uint8Array([n & 255, (n >> 8) & 255, (n >> 16) & 255]);
function riffChunk(type: string, data: Uint8Array) {
  return concat([te.encode(type), le32(data.length), data, ...(data.length % 2 ? [new Uint8Array([0])] : [])]);
}

function webp(src: Uint8Array, m: ImageMeta) {
  const chunks: { type: string; data: Uint8Array }[] = [];
  const dv = new DataView(src.buffer, src.byteOffset, src.byteLength);
  for (let i = 12; i + 8 <= src.length;) {
    const type = String.fromCharCode(...src.subarray(i, i + 4));
    const len = dv.getUint32(i + 4, true);
    chunks.push({ type, data: src.subarray(i + 8, i + 8 + len) });
    i += 8 + len + (len % 2);
  }
  const body = chunks.filter((c) => !["EXIF", "XMP ", "C2PA", "c2pa"].includes(c.type));
  let x = body.find((c) => c.type === "VP8X");
  if (!x) {
    const img = body.find((c) => c.type === "VP8 " || c.type === "VP8L");
    if (!img) throw new Error("WebP không hợp lệ");
    let w: number, h: number, alpha = false;
    if (img.type === "VP8 ") { w = (img.data[6] | (img.data[7] << 8)) & 0x3fff; h = (img.data[8] | (img.data[9] << 8)) & 0x3fff; }
    else { const b = img.data; const bits = b[1] | (b[2] << 8) | (b[3] << 16) | (b[4] << 24); w = (bits & 0x3fff) + 1; h = ((bits >> 14) & 0x3fff) + 1; alpha = ((bits >> 28) & 1) === 1; }
    x = { type: "VP8X", data: concat([new Uint8Array([alpha ? 0x10 : 0, 0, 0, 0]), le24(w - 1), le24(h - 1)]) };
    body.unshift(x);
  }
  const flags = new Uint8Array(x.data);
  flags[0] = (flags[0] & ~0x08) | 0x04; // bỏ cờ EXIF, bật cờ XMP
  x.data = flags;
  body.push({ type: "XMP ", data: te.encode(xmpPacket(m)) });
  const payload = concat([te.encode("WEBP"), ...body.map((c) => riffChunk(c.type, c.data))]);
  return concat([te.encode("RIFF"), le32(payload.length), payload]);
}

/** Trả về ảnh đã làm sạch + gắn thuộc tính; định dạng khác (gif, svg, avif, video…) giữ nguyên. */
export function stampImage(src: Uint8Array, mime: string, m: ImageMeta): Uint8Array {
  try {
    if (mime === "image/jpeg" && src[0] === 0xff && src[1] === 0xd8) return jpeg(src, m);
    if (mime === "image/png" && src[0] === 0x89 && src[1] === 0x50) return png(src, m);
    if (mime === "image/webp" && startsWith(src, "RIFF") && startsWith(src.subarray(8), "WEBP")) return webp(src, m);
  } catch { /* tệp lạ: giữ nguyên còn hơn làm hỏng */ }
  return src;
}

/** Tên tệp thân thiện SEO: tiếng Việt không dấu, gạch nối, ≤ 70 ký tự, cắt ở ranh giới từ. */
export function seoFileName(text: string, max = 70) {
  const s = text.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  if (s.length <= max) return s || "anh";
  return s.slice(0, max).replace(/-[^-]*$/, "") || "anh";
}
