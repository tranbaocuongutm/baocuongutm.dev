// Phân loại báo cáo: lĩnh vực → chuyên ngành. Mỗi chuyên ngành có trang riêng /chuyen-nganh/<slug>.
// Bài tự vào chuyên ngành theo đường dẫn tiếng Việt, rồi tới thẻ; không khớp thì vào chuyên ngành đầu của lĩnh vực.
import type { L10n } from "./i18n";
import { slugify } from "./slug";

export type Specialty = { slug: string; name: L10n; desc: L10n; match: RegExp };
export type Area = { id: "game" | "cafe" | "software"; name: L10n; specialties: Specialty[] };

export const AREAS: Area[] = [
  {
    id: "game", name: { vi: "Game và đồ hoạ", en: "Games and graphics" },
    specialties: [
      { slug: "phat-hanh-game", name: { vi: "Phát hành game", en: "Game publishing" }, match: /google-play|steam|kiem-tien|phat-hanh|xuat-game|app-store/,
        desc: { vi: "Đưa game lên cửa hàng ứng dụng, qua kiểm duyệt và tạo doanh thu.", en: "Shipping games to stores, passing review and earning revenue." } },
      { slug: "du-an-game-indie", name: { vi: "Dự án game indie", en: "Indie game projects" }, match: /game-jam|indie|lo-trinh|cong-cu|nhac-nen/,
        desc: { vi: "Lên kế hoạch, giữ phạm vi và hoàn thành một game khi làm một mình hoặc nhóm nhỏ.", en: "Planning, scoping and finishing a game alone or with a small team." } },
      { slug: "do-hoa-game", name: { vi: "Đồ hoạ game", en: "Game graphics" }, match: /pixel|shader|sprite|hieu-ung/,
        desc: { vi: "Pixel art, shader và hiệu ứng hình ảnh cho game 2D.", en: "Pixel art, shaders and visual effects for 2D games." } },
      { slug: "ky-thuat-game", name: { vi: "Kỹ thuật game", en: "Game engineering" }, match: /engine|toi-uu|hieu-nang|godot|unity|\bgit\b|luu-game/,
        desc: { vi: "Chọn engine, viết mã và tối ưu hiệu năng trên thiết bị thật.", en: "Choosing engines, writing code and tuning performance on real devices." } },
    ],
  },
  {
    id: "cafe", name: { vi: "Kinh doanh cà phê", en: "Coffee business" },
    specialties: [
      { slug: "mo-quan-ca-phe", name: { vi: "Mở quán cà phê", en: "Opening a café" }, match: /mo-quan|mo-xe|bao-nhieu-von|thu-tuc|giay-phep/,
        desc: { vi: "Vốn đầu tư, điểm hoà vốn, thủ tục và vị trí khi mở quán hoặc xe cà phê.", en: "Capital, break-even, permits and location for a café or coffee cart." } },
      { slug: "van-hanh-quan", name: { vi: "Giá vốn và vận hành", en: "Costing and operations" }, match: /gia-von|dinh-gia|tinh-luong|nhan-vien|ton-kho|phan-mem-quan-ly/,
        desc: { vi: "Tính giá vốn, định giá, nhân sự và kiểm soát thất thoát.", en: "Unit cost, pricing, staffing and loss control." } },
      { slug: "menu-marketing-quan", name: { vi: "Menu và marketing", en: "Menu and marketing" }, match: /menu|marketing|google-maps|zalo/,
        desc: { vi: "Thiết kế thực đơn, thu hút khách khu vực và giữ khách quay lại.", en: "Menu design, local reach and customer retention." } },
      { slug: "nguon-hang-thiet-bi", name: { vi: "Nguồn hàng và thiết bị", en: "Supply and equipment" }, match: /nha-cung-cap|may-pha|may-xay|nguon-hang|quang-chau/,
        desc: { vi: "Tìm nhà cung cấp, chọn máy và kiểm tra trước khi mua.", en: "Finding suppliers, choosing machines and checking before you buy." } },
    ],
  },
  {
    id: "software", name: { vi: "Phần mềm", en: "Software" },
    specialties: [
      { slug: "phat-trien-ung-dung", name: { vi: "Phát triển ứng dụng", en: "App development" }, match: /ung-dung|cloudflare|web|phan-mem/,
        desc: { vi: "Ứng dụng web và phần mềm đa nền tảng.", en: "Web apps and cross-platform software." } },
    ],
  },
];

export const SPECIALTIES = AREAS.flatMap((a) => a.specialties.map((s) => ({ ...s, area: a })));
export const specialtyBySlug = (slug: string) => SPECIALTIES.find((s) => s.slug === slug);

const AREA_OF: Record<string, Area["id"]> = {
  gamer: "game", owner: "cafe", cat_game: "game", "cat-game": "game", cat_cafe: "cafe", "cat-cafe": "cafe", "cat-dev": "software",
};

/** slug = đường dẫn bản tiếng Việt (nếu có) để hai ngôn ngữ luôn cùng chuyên ngành */
export function classify(p: { slug: string; tags: string[]; category?: string | null; campaign?: string | null }): string {
  const id = AREA_OF[p.category ?? ""] ?? AREA_OF[p.campaign ?? ""] ?? (/ca-phe|quan-|cafe/.test(p.slug) ? "cafe" : /game|godot|pixel/.test(p.slug) ? "game" : "software");
  const list = AREAS.find((a) => a.id === id)!.specialties;
  const tags = p.tags.map((t) => slugify(t)).join(" ");
  return (list.find((s) => s.match.test(p.slug)) ?? list.find((s) => s.match.test(tags)) ?? list[0]).slug;
}
