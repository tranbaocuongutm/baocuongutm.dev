import { MEDIA_CDN } from "~/lib/media-url";
import { isRouteErrorResponse, Links, Meta, Outlet, Scripts, ScrollRestoration, useLoaderData, useLocation, useRouteLoaderData } from "react-router";
import { Provider } from "react-redux";
import { useState } from "react";
import type { Route } from "./+types/root";
import { getSite, themeCss } from "./lib/site.server";
import { makeStore, type Mode } from "./store";
import { RoughProvider } from "./components/rough/rough";
import { isLang, DEFAULT_LANG } from "./lib/i18n";
import "./app.css";
import { ArrowLeft } from "lucide-react";
import { PendingButtons } from "./components/Pending";
import { seoSettings, VERIFY_META } from "./lib/indexnow.server";
import { BRAND } from "~/lib/brand";

export async function loader({ request, context }: Route.LoaderArgs) {
  const [{ site, theme, modules }, seoCfg] = await Promise.all([getSite(context), seoSettings(context)]);
  const mode = (request.headers.get("cookie")?.match(/bc_mode=(light|dark|system)/)?.[1] ?? "system") as Mode;
  const path = new URL(request.url).pathname;
  const seg = path.split("/")[1];
  // App quản trị trong Telegram: đổi bảng màu theo giao diện Telegram ngay từ máy chủ (không nháy màu)
  const tg = path === "/admin/tg" || path.startsWith("/admin/tg/");
  const lang = isLang(seg) ? seg : DEFAULT_LANG;
  const verify = Object.entries(seoCfg.verify ?? {}).filter(([k, v]) => v && VERIFY_META[k]).map(([k, v]) => ({ name: VERIFY_META[k], content: v! }));
  return { site, theme, modules, mode, lang, verify, tg, css: themeCss(theme.tokens) };
}

export const links: Route.LinksFunction = () => [
  { rel: "icon", href: BRAND.favicon, type: "image/svg+xml" },
  { rel: "apple-touch-icon", href: BRAND.appleIcon },
  ...(import.meta.env.PROD ? [{ rel: "preconnect", href: MEDIA_CDN }] : []),
  { rel: "preconnect", href: "https://fonts.googleapis.com" },
  { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
  { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Inter:wght@400..700&family=Baloo+2:wght@600;700;800&family=Source+Serif+4:opsz,wght@8..60,400..700&display=swap" },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const data = useRouteLoaderData<typeof loader>("root");
  return (
    <html lang={data?.lang ?? "vi"} data-mode={data?.mode === "system" ? undefined : data?.mode} className={data?.tg ? "tg" : undefined} suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        {data?.verify.map((m) => <meta key={m.name} name={m.name} content={m.content} />)}
        <Meta />
        <Links />
        {data?.tg && <script src="https://telegram.org/js/telegram-web-app.js" />}
        {data && <style dangerouslySetInnerHTML={{ __html: data.css }} />}
      </head>
      <body>
        {children}
        <ScrollRestoration getKey={(l) => (l.pathname.startsWith("/admin/tg") ? l.pathname : l.key)} />
        <Scripts />
        {/* Cloudflare Web Analytics gắn thủ công (tắt tự chèn) để Cloudflare không sửa HTML → giữ được ETag/304 */}
        {import.meta.env.PROD && <script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "2eed4eba007c475ba845d2058f5a2e77"}' />}
      </body>
    </html>
  );
}

export default function App() {
  const { theme, mode } = useLoaderData<typeof loader>();
  const admin = useLocation().pathname.startsWith("/admin"); // khu quản trị có thanh chạy riêng
  const [store] = useState(() => makeStore({ ui: { mode } }));
  return (
    <Provider store={store}>
      <RoughProvider value={theme.tokens.rough}>
        <Outlet />
        <PendingButtons bar={!admin} />
      </RoughProvider>
    </Provider>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  let title = "Ối!";
  let details = "Có lỗi không mong muốn.";
  if (isRouteErrorResponse(error)) {
    title = error.status === 404 ? "404" : String(error.status);
    details = error.status === 404 ? "Không tìm thấy trang này." : typeof error.data === "string" ? error.data : error.statusText || details;
  } else if (import.meta.env.DEV && error instanceof Error) details = error.message;
  return (
    <main className="grid min-h-dvh place-items-center px-4 sm:px-6 text-center">
      <div>
        <p className="eyebrow">{title === "404" ? "Lỗi 404" : "Lỗi"}</p>
        <h1 className="mt-2 text-6xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-3 sm:mt-4 text-muted">{details}</p>
        <a href="/" className="btn btn-primary mt-5 sm:mt-8"><ArrowLeft size={16} aria-hidden /> Về trang chủ</a>
      </div>
    </main>
  );
}
