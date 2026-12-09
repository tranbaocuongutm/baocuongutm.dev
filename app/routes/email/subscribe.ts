// POST /email/subscribe — form đăng ký bản tin (double opt-in). Trả JSON cho fetcher.
import { data } from "react-router";
import type { Route } from "./+types/subscribe";
import { cfContext } from "~/lib/context";
import { subscribe } from "~/lib/newsletter.server";

export async function loader() { throw new Response(null, { status: 302, headers: { Location: "/" } }); }

export async function action({ request, context }: Route.ActionArgs) {
  const { env } = context.get(cfContext);
  const f = await request.formData();
  if (f.get("website")) return { ok: true, state: "check-inbox" as const }; // bẫy bot
  if (f.get("consent") !== "on") return data({ ok: false, error: "consent" as const }, { status: 400 });
  const r = await subscribe(env, {
    email: String(f.get("email") ?? ""), name: String(f.get("name") ?? ""),
    segments: f.getAll("segments").map(String), source: String(f.get("source") ?? "site"),
    lang: String(f.get("lang") ?? "vi"), ip: request.headers.get("cf-connecting-ip") ?? undefined,
  });
  return r.ok ? r : data(r, { status: r.error === "rate" ? 429 : 400 });
}
