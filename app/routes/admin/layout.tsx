import { Form, Link, NavLink, Outlet, useLoaderData, useLocation } from "react-router";
import { useEffect } from "react";
import type { Route } from "./+types/layout";
import { authMiddleware, requireUser } from "~/lib/auth.server";
import { getSite } from "~/lib/site.server";
import { can, ROLE_PERMS, type Perm } from "~/lib/perms";
import { at, type AKey } from "~/lib/admin-i18n";
import { Toasts } from "~/components/admin/ui";
import { actions, useAppDispatch, useAppSelector } from "~/store";

export const middleware: Route.MiddlewareFunction[] = [authMiddleware];

export async function loader({ context }: Route.LoaderArgs) {
  const user = requireUser(context);
  const { modules } = await getSite(context);
  return { user, perms: ROLE_PERMS[user.role], modules: Object.fromEntries(Object.entries(modules).map(([k, v]) => [k, v.enabled])) };
}

export const meta = () => [{ name: "robots", content: "noindex" }];

const NAV: { to: string; k: AKey; icon: string; perm: Perm; module?: string }[] = [
  { to: "/admin", k: "dashboard", icon: "▦", perm: "dashboard" },
  { to: "/admin/posts", k: "posts", icon: "✎", perm: "posts.read", module: "blog" },
  { to: "/admin/posters", k: "posters", icon: "▣", perm: "posters.write", module: "posters" },
  { to: "/admin/media", k: "media", icon: "◫", perm: "media.write" },
  { to: "/admin/crm", k: "crm", icon: "☺", perm: "crm.read", module: "crm" },
  { to: "/admin/themes", k: "themes", icon: "◐", perm: "themes.write" },
  { to: "/admin/modules", k: "modules", icon: "⚙", perm: "modules.write" },
  { to: "/admin/users", k: "users", icon: "♟", perm: "users.manage" },
  { to: "/admin/settings", k: "settings", icon: "☰", perm: "settings.write" },
  { to: "/admin/audit", k: "audit", icon: "⌚", perm: "audit.read" },
];

export default function AdminLayout() {
  const { user, modules } = useLoaderData<typeof loader>();
  const open = useAppSelector((s) => s.ui.sidebarOpen);
  const lang = useAppSelector((s) => s.ui.adminLang);
  const dispatch = useAppDispatch();
  const loc = useLocation();
  useEffect(() => { dispatch(actions.setAdminLang(user.locale)); }, [user.locale, dispatch]);
  useEffect(() => { dispatch(actions.toggleSidebar(false)); }, [loc.pathname, dispatch]);
  const items = NAV.filter((n) => can(user.role, n.perm) && (!n.module || modules[n.module]));
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[240px_1fr]">
      <aside className={`fixed lg:sticky top-0 z-40 h-dvh w-[240px] bg-paper border-r-2 border-ink p-4 flex flex-col gap-1 transition-transform ${open ? "translate-x-0" : "-translate-x-full lg:translate-x-0"}`}>
        <Link to="/admin" className="text-xl font-extrabold mb-4 px-2">baocuongutm<span className="text-accent">.cms</span></Link>
        {items.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.to === "/admin"}
            className={({ isActive }) => `flex items-center gap-3 px-3 py-1.5 rounded-xl font-bold ${isActive ? "bg-ink text-bg" : "hover:bg-[color-mix(in_srgb,var(--ink)_8%,transparent)]"}`}>
            <span className="w-5 text-center">{n.icon}</span>{at(lang, n.k)}
          </NavLink>
        ))}
        <div className="mt-auto grid gap-1 pt-4 border-t border-dashed border-muted text-sm">
          <NavLink to="/admin/account" className="px-3 py-1 font-bold">{user.name}<div className="text-xs text-muted font-semibold">{user.role} · {at(lang, "account")}</div></NavLink>
          <a href="/" target="_blank" className="px-3 py-1 font-bold">↗ {at(lang, "viewSite")}</a>
          <Form method="post" action="/admin/logout"><button className="px-3 py-1 font-bold text-left w-full">⎋ {at(lang, "logout")}</button></Form>
        </div>
      </aside>
      {open && <div className="fixed inset-0 z-30 bg-black/30 lg:hidden" onClick={() => dispatch(actions.toggleSidebar(false))} />}
      <div className="min-w-0">
        <div className="lg:hidden sticky top-0 z-20 flex items-center gap-3 px-4 py-2 bg-bg border-b-2 border-ink">
          <button className="btn btn-sm" onClick={() => dispatch(actions.toggleSidebar())} aria-label="Menu">☰</button>
          <span className="font-extrabold">baocuongutm.cms</span>
        </div>
        <main className="p-5 lg:p-8 max-w-[1200px]"><Outlet /></main>
      </div>
      <Toasts />
    </div>
  );
}
