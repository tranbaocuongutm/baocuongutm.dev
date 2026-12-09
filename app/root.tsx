import { isRouteErrorResponse, Links, Meta, Outlet, Scripts, ScrollRestoration, useLoaderData, useRouteLoaderData } from "react-router";
import { Provider } from "react-redux";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import type { Route } from "./+types/root";
import { getSite, themeCss } from "./lib/site.server";
import { makeStore, type Mode } from "./store";
import { RoughProvider } from "./components/rough/rough";
import { isLang, DEFAULT_LANG } from "./lib/i18n";
import "./app.css";

export async function loader({ request, context }: Route.LoaderArgs) {
  const { site, theme, modules } = await getSite(context);
  const mode = (request.headers.get("cookie")?.match(/bc_mode=(light|dark|system)/)?.[1] ?? "system") as Mode;
  const seg = new URL(request.url).pathname.split("/")[1];
  const lang = isLang(seg) ? seg : DEFAULT_LANG;
  return { site, theme, modules, mode, lang, css: themeCss(theme.tokens) };
}

export const links: Route.LinksFunction = () => [
  { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
  { rel: "preconnect", href: "https://fonts.googleapis.com" },
  { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
  { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Inter:wght@400..700&family=Baloo+2:wght@600;700;800&display=swap" },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const data = useRouteLoaderData<typeof loader>("root");
  return (
    <html lang={data?.lang ?? "vi"} data-mode={data?.mode === "system" ? undefined : data?.mode}>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <Meta />
        <Links />
        {data && <style dangerouslySetInnerHTML={{ __html: data.css }} />}
      </head>
      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  const { theme, mode } = useLoaderData<typeof loader>();
  const [store] = useState(() => makeStore({ ui: { mode } }));
  const [qc] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, refetchOnWindowFocus: false } } }));
  return (
    <Provider store={store}>
      <QueryClientProvider client={qc}>
        <RoughProvider value={theme.tokens.rough}>
          <Outlet />
        </RoughProvider>
      </QueryClientProvider>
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
    <main className="grid min-h-dvh place-items-center px-6 text-center">
      <div>
        <p className="eyebrow">{title === "404" ? "Lỗi 404" : "Lỗi"}</p>
        <h1 className="mt-2 text-6xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-4 text-muted">{details}</p>
        <a href="/" className="btn btn-primary mt-8">← Về trang chủ</a>
      </div>
    </main>
  );
}
