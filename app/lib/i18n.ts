// Đa ngôn ngữ: URL công khai có tiền tố /en (vi là mặc định, không tiền tố).
export const LANGS = ["vi", "en"] as const;
export type Lang = (typeof LANGS)[number];
export const DEFAULT_LANG: Lang = "vi";
export const LANG_NAMES: Record<Lang, string> = { vi: "Tiếng Việt", en: "English" };

export const isLang = (s: unknown): s is Lang => LANGS.includes(s as Lang);

export function resolveLang(param: string | undefined): Lang {
  if (param === undefined) return DEFAULT_LANG;
  if (param === DEFAULT_LANG) throw new Response(null, { status: 301, headers: { Location: "/" } });
  if (!isLang(param)) throw new Response("Not found", { status: 404 });
  return param;
}

export const localePath = (lang: Lang, path = "/") =>
  lang === DEFAULT_LANG ? path : `/${lang}${path === "/" ? "" : path}`;

export type L10n = Partial<Record<Lang, string>>;
export const pick = (v: L10n | string | null | undefined, lang: Lang) =>
  v == null ? "" : typeof v === "string" ? v : v[lang] ?? v[DEFAULT_LANG] ?? Object.values(v)[0] ?? "";

const dict = {
  vi: {
    "nav.home": "Trang chủ", "nav.fields": "Chuyên ngành", "nav.science": "Khoa học", "nav.blog": "Báo cáo", "nav.contact": "Liên hệ",
    "home.doing": "Đang làm", "home.try": "chơi thử", "home.swipe": "Kéo ngang để xem tiếp",
    "home.latest": "Bài viết mới", "home.allPosts": "Xem tất cả báo cáo",
    "blog.title": "Thư viện báo cáo", "blog.empty": "Chưa có báo cáo nào.", "blog.read": "Đọc tiếp",
    "blog.minutes": "phút đọc", "blog.back": "Tất cả bài viết", "blog.otherLang": "Đọc bản tiếng Anh", "blog.toc": "Mục lục", "blog.related": "Báo cáo liên quan", "blog.author": "Tác giả", "blog.updated": "Cập nhật", "blog.machine": "Bản dịch có AI hỗ trợ từ bài gốc.", "blog.note": "Lời bình của tác giả", "blog.noteAi": "Soạn bởi trợ lý AI theo góc nhìn của tác giả", "blog.authorBio": "Làm game, đồ hoạ và phần mềm; vận hành quán True Cafe. Viết từ những gì tự làm và tự đo.",
    "contact.title": "Gửi lời nhắn cho mình", "contact.name": "Tên của bạn", "contact.email": "Email",
    "contact.phone": "Số điện thoại (không bắt buộc)", "contact.message": "Bạn cần gì? Kể ngắn gọn là được.",
    "contact.send": "Gửi lời nhắn", "contact.sent": "Đã nhận! Mình sẽ phản hồi sớm.",
    "contact.error": "Kiểm tra lại tên, email hoặc số điện thoại.", "contact.reach": "Email hoặc số điện thoại/Zalo",
    "contact.hint": "Thường phản hồi trong 24 giờ.", "contact.topic": "Chủ đề", "contact.sending": "Đang gửi…",
    "contact.again": "Gửi thêm", "contact.rate": "Bạn gửi hơi nhiều, thử lại sau ít phút nhé.", "footer.rights": "baocuongutm.dev",
    "poster.prev": "Poster trước", "poster.next": "Poster sau",
  },
  en: {
    "nav.home": "Home", "nav.fields": "Fields", "nav.science": "Science", "nav.blog": "Reports", "nav.contact": "Contact",
    "home.doing": "Now building", "home.try": "play it", "home.swipe": "Swipe to see more",
    "home.latest": "Latest posts", "home.allPosts": "See all reports",
    "blog.title": "Report library", "blog.empty": "No reports yet.", "blog.read": "Read more",
    "blog.minutes": "min read", "blog.back": "All posts", "blog.otherLang": "Đọc bản tiếng Việt", "blog.toc": "Contents", "blog.related": "Related reports", "blog.author": "Author", "blog.updated": "Updated", "blog.machine": "Translated from the Vietnamese original with AI assistance.", "blog.note": "Author's note", "blog.noteAi": "Drafted by an AI assistant in the author's voice", "blog.authorBio": "Builds games, graphics and software; runs True Cafe. Writes from hands-on work.",
    "contact.title": "Drop me a message", "contact.name": "Your name", "contact.email": "Email",
    "contact.phone": "Phone (optional)", "contact.message": "What do you need? A few lines is fine.",
    "contact.send": "Send message", "contact.sent": "Got it! I'll get back to you soon.",
    "contact.error": "Please check your name and email or phone.", "contact.reach": "Email or phone",
    "contact.hint": "I usually reply within 24 hours.", "contact.topic": "Topic", "contact.sending": "Sending…",
    "contact.again": "Send another", "contact.rate": "Too many messages — please try again in a few minutes.", "footer.rights": "baocuongutm.dev",
    "poster.prev": "Previous poster", "poster.next": "Next poster",
  },
} satisfies Record<Lang, Record<string, string>>;

export type TKey = keyof (typeof dict)["vi"];
export const t = (lang: Lang, key: TKey) => dict[lang][key] ?? dict.vi[key];
