import type { Route } from "./+types/set-mode";
export async function action({ request }: Route.ActionArgs) {
  const mode = String((await request.formData()).get("mode"));
  const v = ["light", "dark", "system"].includes(mode) ? mode : "system";
  return new Response(null, { status: 204, headers: { "Set-Cookie": `bc_mode=${v}; Path=/; Max-Age=31536000; SameSite=Lax` } });
}
