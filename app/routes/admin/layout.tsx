import { Form, Link, NavLink, Outlet, useLoaderData, useLocation, useNavigation } from "react-router";
import { useEffect, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Route } from "./+types/layout";
import { authMiddleware, requireUser } from "~/lib/auth.server";
import { getSite } from "~/lib/site.server";
import { can, ROLE_PERMS, type Perm } from "~/lib/perms";
import { at, type AKey } from "~/lib/admin-i18n";
import { Toasts } from "~/components/admin/ui";
import { Icon } from "~/components/admin/icons";
import { actions, useAppDispatch, useAppSelector } from "~/store";
import { BRAND } from "~/lib/brand";
import { PendingMutations } from "~/components/PendingMutations";

export const middleware: Route.MiddlewareFunction[] = [authMiddleware];

export async function loader({ context }: Route.LoaderArgs) {
  const user = requireUser(context);
  const { modules } = await getSite(context);
  return { user, perms: ROLE_PERMS[user.role], modules: Object.fromEntries(Object.entries(modules).map(([k, v]) => [k, v.enabled])) };
}

export const meta = () => [{ name: "robots", content: "noindex" }];

const NAV: { sec?: string; to: string; k: AKey | string; icon: string; perm: Perm; ext?: string }[] = [
  { to: "/admin", k: "dashboard", icon: "dashboard", perm: "dashboard" },
  { sec: "Nội dung", to: "/admin/pages", k: "Trang", icon: "pages", perm: "pages.write" },
  { to: "/admin/posts", k: "posts", icon: "posts", perm: "posts.read", ext: "blog" },
  { to: "/admin/series", k: "Đặc san khoa học", icon: "science", perm: "posts.publish", ext: "blog" },
  { to: "/admin/posters", k: "posters", icon: "poster", perm: "posters.write", ext: "posters" },
  { to: "/admin/library", k: "Thư viện khối", icon: "library", perm: "pages.write" },
  { to: "/admin/media", k: "media", icon: "media", perm: "media.write" },
  { sec: "Kinh doanh", to: "/admin/crm", k: "crm", icon: "crm", perm: "crm.read", ext: "crm" },
  { to: "/admin/inbox", k: "Hộp thư", icon: "mail", perm: "crm.read", ext: "email" },
  { to: "/admin/newsletter", k: "Email marketing", icon: "send", perm: "crm.read", ext: "email" },
  { to: "/admin/tasks", k: "Việc cần làm", icon: "checkCircle", perm: "dashboard" },
  { sec: "Hệ thống", to: "/admin/themes", k: "themes", icon: "theme", perm: "themes.write" },
  { to: "/admin/extensions", k: "Mô-đun", icon: "ext", perm: "modules.write" },
  { to: "/admin/users", k: "users", icon: "users", perm: "users.manage" },
  { to: "/admin/settings", k: "settings", icon: "settings", perm: "settings.write" },
  { to: "/admin/audit", k: "audit", icon: "audit", perm: "audit.read" },
];

const ROLE_LABEL: Record<string, string> = { owner: "Chủ site", admin: "Quản trị", editor: "Biên tập", author: "Tác giả", sales: "Bán hàng", viewer: "Chỉ xem" };

export default function AdminLayout() {
  const { user, modules } = useLoaderData<typeof loader>();
  const open = useAppSelector((s) => s.ui.sidebarOpen);
  const lang = useAppSelector((s) => s.ui.adminLang);
  const dispatch = useAppDispatch();
  const loc = useLocation();
  // Đang chuyển trang: sau 120ms hiện thanh chạy trên cùng và khung chờ, tránh cảm giác bấm mà không phản hồi
  const nav = useNavigation();
  const moving = nav.state === "loading" && !!nav.location && nav.location.pathname !== loc.pathname;
  const busy = nav.state !== "idle";
  const [slow, setSlow] = useState(false);
  useEffect(() => { if (!busy) { setSlow(false); return; } const h = setTimeout(() => setSlow(true), 120); return () => clearTimeout(h); }, [busy]);
  useEffect(() => { dispatch(actions.setAdminLang(user.locale)); }, [user.locale, dispatch]);
  useEffect(() => { dispatch(actions.toggleSidebar(false)); }, [loc.pathname, dispatch]);
  const items = NAV.filter((n) => can(user.role, n.perm) && (!n.ext || modules[n.ext]));
  // React Query chỉ cần trong khu quản trị → không nằm trong gói JS của trang công khai
  const [qc] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, refetchOnWindowFocus: false } } }));
  const label = (k: string) => (k.includes(" ") || /[A-ZĐ]/.test(k[0]) ? k : at(lang, k as AKey));
  return (
    <QueryClientProvider client={qc}>
    <PendingMutations />
    <div className="admin min-h-dvh lg:grid lg:grid-cols-[248px_1fr]">
      <aside className={`glass fixed lg:sticky top-0 z-40 h-dvh w-[248px] border-r border-line px-3 py-3 sm:py-4 flex flex-col transition-transform ${open ? "translate-x-0" : "-translate-x-full lg:translate-x-0"}`}>
        <Link to="/admin" className="flex items-center gap-2 px-2 mb-3">
          <img src={BRAND.logo} alt="" width={28} height={28} className="size-7 rounded-lg" />
          <span className="font-semibold">baocuongutm</span>
        </Link>
        <nav className="nav-list grid gap-0.5 overflow-y-auto">
          {items.map((n) => (
            <div key={n.to}>
              {n.sec && <div className="sec">{n.sec}</div>}
              <NavLink to={n.to} end={n.to === "/admin"}><Icon name={n.icon} size={17} />{label(String(n.k))}</NavLink>
            </div>
          ))}
        </nav>
        <div className="nav-list mt-auto grid gap-0.5 pt-3 border-t border-line text-sm">
          <NavLink to="/admin/account"><Icon name="user" size={17} /><span className="min-w-0 truncate">{user.name}<span className="block text-xs opacity-70">{ROLE_LABEL[user.role] ?? user.role}</span></span></NavLink>
          <a href="/" target="_blank" rel="noopener"><Icon name="external" size={17} />{at(lang, "viewSite")}</a>
          <Form method="post" action="/admin/logout"><button className="w-full min-h-11 flex items-center gap-2.5 px-[.65rem] py-[.42rem] rounded-lg hover:bg-fill font-medium"><Icon name="logout" size={17} />{at(lang, "logout")}</button></Form>
        </div>
      </aside>
      {open && <div className="fixed inset-0 z-30 bg-black/30 lg:hidden" onClick={() => dispatch(actions.toggleSidebar(false))} />}
      <div className="min-w-0">
        <div className="glass lg:hidden sticky top-0 z-20 flex h-14 items-center gap-2 px-2 border-b border-line">
          <button className="icon-btn min-h-11 min-w-11" onClick={() => dispatch(actions.toggleSidebar())} aria-label="Mở menu" title="Mở menu"><Icon name="menu" /></button>
          <span className="font-semibold">baocuongutm</span>
        </div>
        {slow && <div className="nav-progress" role="progressbar" aria-label="Đang tải" />}
        <main className="px-3 py-3 sm:px-6 sm:py-5 lg:px-10 lg:py-8 max-w-[1280px] pb-[max(1.25rem,env(safe-area-inset-bottom))]" aria-busy={busy}>
          {moving && slow ? <PageSkeleton /> : <Outlet />}
        </main>
      </div>
      <Toasts />
    </div>
    </QueryClientProvider>
  );
}

/** Khung chờ khi đang mở trang khác: tiêu đề + vài dòng, đúng nhịp bố cục các trang quản trị */
function PageSkeleton() {
  return (
    <div className="grid gap-3 animate-pulse" aria-hidden="true">
      <div className="flex items-center justify-between gap-3"><div className="h-8 w-40 rounded-lg bg-fill" /><div className="h-10 w-28 rounded-full bg-fill" /></div>
      <div className="h-11 w-full rounded-xl bg-fill" />
      {[0, 1, 2, 3, 4].map((i) => <div key={i} className="card p-4 grid gap-2"><div className="h-4 w-2/3 rounded bg-fill" /><div className="h-3 w-1/3 rounded bg-fill" /></div>)}
    </div>
  );
}
