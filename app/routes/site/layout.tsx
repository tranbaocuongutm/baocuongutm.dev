import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useFetcher, useLoaderData, useLocation, useRouteLoaderData } from "react-router";
import type { Route } from "./+types/layout";
import { navPages } from "~/lib/pages.server";
import { isLang } from "~/lib/i18n";
import { LANGS, LANG_NAMES, localePath, t, DEFAULT_LANG, type Lang } from "~/lib/i18n";
import { actions, useAppDispatch, useAppSelector, type Mode } from "~/store";
import type { loader as rootLoader } from "~/root";
import { Menu, Moon, Sun, SunMoon, X } from "lucide-react";
import { BRAND } from "~/lib/brand";

/** Đổi URL hiện tại sang ngôn ngữ khác (blog có slug riêng → về trang blog) */
function switchPath(pathname: string, from: Lang, to: Lang) {
  let rest = from === DEFAULT_LANG ? pathname : pathname.replace(new RegExp(`^/${from}`), "") || "/";
  if (/^\/khoa-hoc\/.+/.test(rest)) return localePath(to, rest);
  if (/^\/blog\/.+/.test(rest) || /^\/p\/.+/.test(rest)) rest = "/blog";
  // trang dựng bằng khối dùng chung đường dẫn cho mọi ngôn ngữ
  return localePath(to, rest);
}

function ModeToggle() {
  const mode = useAppSelector((s) => s.ui.mode);
  const dispatch = useAppDispatch();
  const fetcher = useFetcher();
  const next: Record<Mode, Mode> = { system: "light", light: "dark", dark: "system" };
  const ModeIcon = { system: SunMoon, light: Sun, dark: Moon }[mode];
  return (
    <button className="icon-btn size-9" title={`Chế độ: ${mode}`} aria-label="Đổi sáng/tối"
      onClick={() => {
        const m = next[mode];
        dispatch(actions.setMode(m));
        if (m === "system") document.documentElement.removeAttribute("data-mode");
        else document.documentElement.setAttribute("data-mode", m);
        fetcher.submit({ mode: m }, { method: "post", action: "/set-mode" });
      }}>
      <ModeIcon size={18} strokeWidth={1.75} aria-hidden />
    </button>
  );
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const seg = new URL(request.url).pathname.split("/")[1];
  return { nav: await navPages(context, isLang(seg) ? seg : DEFAULT_LANG) };
}

export default function SiteLayout() {
  const { nav } = useLoaderData<typeof loader>();
  const { pathname } = useLocation();
  const seg = pathname.split("/")[1];
  const lang: Lang = isLang(seg) ? seg : DEFAULT_LANG;
  const root = useRouteLoaderData<typeof rootLoader>("root");
  const blogOn = root?.modules.blog?.enabled;
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);
  const links = [
    { to: localePath(lang), label: t(lang, "nav.home"), end: true },
    ...nav.map((n) => ({ to: localePath(lang, n.path), label: n.title, end: false })),
    ...(blogOn ? [{ to: localePath(lang, "/khoa-hoc"), label: t(lang, "nav.science"), end: false }, { to: localePath(lang, "/chuyen-nganh"), label: t(lang, "nav.fields"), end: false }, { to: localePath(lang, "/blog"), label: t(lang, "nav.blog"), end: false }] : []),
  ];
  const linkCls = ({ isActive }: { isActive: boolean }) =>
    `rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${isActive ? "bg-ink text-bg" : "text-ink/75 hover:bg-fill hover:text-ink"}`;
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="glass sticky top-0 z-40 border-b border-line">
        <div className="mx-auto flex h-12 w-full max-w-[1100px] items-center gap-1.5 px-3 sm:h-16 sm:gap-2 sm:px-6">
          <Link to={localePath(lang)} className="mr-auto flex items-center gap-2.5 font-semibold tracking-tight">
            <img src={BRAND.logo} alt="" width={32} height={32} className="size-8 rounded-[9px]" />
            <span className="hidden sm:inline">{root?.site.name ?? "baocuongutm"}</span>
          </Link>
          <nav className="hidden items-center gap-1 md:flex">
            {links.map((l) => <NavLink key={l.to} to={l.to} end={l.end} className={linkCls}>{l.label}</NavLink>)}
          </nav>
          <div className="ml-2 flex items-center gap-1">
            {LANGS.filter((l) => l !== lang).map((l) => (
              <Link key={l} to={switchPath(pathname, lang, l)} hrefLang={l} title={LANG_NAMES[l]}
                className="grid h-9 min-w-9 place-items-center rounded-lg px-2 text-xs font-semibold text-muted hover:bg-fill hover:text-ink">{l.toUpperCase()}</Link>
            ))}
            <ModeToggle />
            <button className="icon-btn size-9 md:hidden" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(!open)}>
              {open ? <X size={20} aria-hidden /> : <Menu size={20} aria-hidden />}
            </button>
          </div>
        </div>
        {open && (
          <nav className="grid gap-1 border-t border-line px-3.5 sm:px-5 py-3 md:hidden">
            {links.map((l) => <NavLink key={l.to} to={l.to} end={l.end} className={({ isActive }) => `rounded-xl px-3 py-2.5 font-medium ${isActive ? "bg-fill" : ""}`}>{l.label}</NavLink>)}
          </nav>
        )}
      </header>
      <main className="flex-1"><Outlet /></main>
      <footer className="border-t border-line">
        <div className="mx-auto flex w-full max-w-[1100px] flex-col items-center justify-between gap-3 px-5 py-5 sm:py-8 text-sm text-muted sm:flex-row sm:px-6">
          <span>© {new Date().getFullYear()} {root?.site.name} · {t(lang, "footer.rights")}</span>
          <span className="flex flex-wrap justify-center gap-x-4 gap-y-1.5">
            <a href={localePath(lang, "/chinh-sach/quyen-rieng-tu")} className="hover:text-ink">{lang === "vi" ? "Quyền riêng tư" : "Privacy"}</a>
            <a href={localePath(lang, "/chinh-sach/dieu-khoan")} className="hover:text-ink">{lang === "vi" ? "Điều khoản" : "Terms"}</a>
            <a href={localePath(lang, "/chinh-sach/ban-tin-email")} className="hover:text-ink">{lang === "vi" ? "Bản tin" : "Newsletter"}</a>
            <a href={localePath(lang, "/chinh-sach/cookie")} className="hover:text-ink">{lang === "vi" ? "Cookie" : "Cookies"}</a>
            {blogOn && <a href="/rss.xml" className="hover:text-ink">RSS</a>}
            <a href="/llms.txt" className="hover:text-ink">llms.txt</a>
          </span>
        </div>
      </footer>
    </div>
  );
}
