import { Link, NavLink, Outlet, useFetcher, useLoaderData, useLocation, useRouteLoaderData } from "react-router";
import type { Route } from "./+types/layout";
import { navPages } from "~/lib/pages.server";
import { isLang } from "~/lib/i18n";
import { LANGS, LANG_NAMES, localePath, t, DEFAULT_LANG, type Lang } from "~/lib/i18n";
import { actions, useAppDispatch, useAppSelector, type Mode } from "~/store";
import type { loader as rootLoader } from "~/root";

/** Đổi URL hiện tại sang ngôn ngữ khác (blog có slug riêng → về trang blog) */
function switchPath(pathname: string, from: Lang, to: Lang) {
  let rest = from === DEFAULT_LANG ? pathname : pathname.replace(new RegExp(`^/${from}`), "") || "/";
  if (/^\/blog\/.+/.test(rest) || /^\/p\/.+/.test(rest)) rest = "/blog";
  // trang dựng bằng khối dùng chung đường dẫn cho mọi ngôn ngữ
  return localePath(to, rest);
}

function ModeToggle() {
  const mode = useAppSelector((s) => s.ui.mode);
  const dispatch = useAppDispatch();
  const fetcher = useFetcher();
  const next: Record<Mode, Mode> = { system: "light", light: "dark", dark: "system" };
  const icon = { system: "◐", light: "☀", dark: "☾" }[mode];
  return (
    <button className="btn btn-ghost btn-sm" title={`Chế độ: ${mode}`} aria-label="Đổi sáng/tối"
      onClick={() => {
        const m = next[mode];
        dispatch(actions.setMode(m));
        if (m === "system") document.documentElement.removeAttribute("data-mode");
        else document.documentElement.setAttribute("data-mode", m);
        fetcher.submit({ mode: m }, { method: "post", action: "/set-mode" });
      }}>{icon}</button>
  );
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const seg = new URL(request.url).pathname.split("/")[1];
  return { nav: await navPages(context, isLang(seg) ? seg : DEFAULT_LANG) };
}

export default function SiteLayout() {
  const { nav } = useLoaderData<typeof loader>();
  const seg = useLocation().pathname.split("/")[1];
  const urlLang = isLang(seg) ? seg : DEFAULT_LANG;
  const lang = urlLang;
  const { pathname } = useLocation();
  const root = useRouteLoaderData<typeof rootLoader>("root");
  const blogOn = root?.modules.blog?.enabled;
  return (
    <div className="min-h-dvh flex flex-col">
      <header className="mx-auto w-full max-w-[1100px] flex items-center gap-2 px-5 pt-4 text-sm font-bold">
        <Link to={localePath(lang)} className="mr-auto">@{root?.site.handle ?? "baocuongutm"}</Link>
        <NavLink to={localePath(lang)} end className={({ isActive }) => `btn btn-ghost btn-sm ${isActive ? "underline" : ""}`}>{t(lang, "nav.home")}</NavLink>
        {nav.map((n) => <NavLink key={n.id} to={localePath(lang, n.path)} className={({ isActive }) => `btn btn-ghost btn-sm ${isActive ? "underline" : ""}`}>{n.title}</NavLink>)}
        {blogOn && <NavLink to={localePath(lang, "/blog")} className={({ isActive }) => `btn btn-ghost btn-sm ${isActive ? "underline" : ""}`}>{t(lang, "nav.blog")}</NavLink>}
        {LANGS.filter((l) => l !== lang).map((l) => (
          <Link key={l} to={switchPath(pathname, lang, l)} hrefLang={l} className="btn btn-ghost btn-sm" title={LANG_NAMES[l]}>{l.toUpperCase()}</Link>
        ))}
        <ModeToggle />
      </header>
      <div className="flex-1"><Outlet /></div>
      <footer className="text-center text-sm font-semibold text-muted px-4 pt-10 pb-8">
        © {new Date().getFullYear()} {root?.site.name} · {t(lang, "footer.rights")} · <a href="/rss.xml" className="underline">RSS</a>
      </footer>
    </div>
  );
}
