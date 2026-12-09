// robots.txt: mở cho mọi công cụ tìm kiếm và trình thu thập AI (tìm kiếm + trích dẫn), chặn khu quản trị.
import type { Route } from "./+types/robots";
const AI = [
  "Googlebot", "Google-Extended", "Bingbot", "Applebot", "Applebot-Extended", "DuckDuckBot", "YandexBot", "Baiduspider", "Yeti", "SeznamBot", "coccocbot-web",
  "GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-SearchBot", "Claude-User", "anthropic-ai",
  "PerplexityBot", "Perplexity-User", "Amazonbot", "meta-externalagent", "DuckAssistBot", "MistralAI-User", "cohere-ai", "YouBot", "CCBot",
];
export function loader(_: Route.LoaderArgs) {
  const body = [
    ...AI.flatMap((ua) => [`User-agent: ${ua}`, "Allow: /", "Disallow: /admin", "Disallow: /api/", ""]),
    "User-agent: *", "Allow: /", "Disallow: /admin", "Disallow: /api/", "",
    "Sitemap: https://baocuongutm.dev/sitemap.xml",
    "# Tóm tắt cho mô hình AI: https://baocuongutm.dev/llms.txt — toàn văn: https://baocuongutm.dev/llms-full.txt", "",
  ].join("\n");
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=86400" } });
}
