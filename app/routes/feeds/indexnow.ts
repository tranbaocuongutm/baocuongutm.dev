import type { Route } from "./+types/indexnow";
import { indexNowKey } from "~/lib/indexnow.server";
export async function loader({ context }: Route.LoaderArgs) {
  return new Response(await indexNowKey(context), { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=86400" } });
}
