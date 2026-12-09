import { redirect } from "react-router";
import type { Route } from "./+types/logout";
import { destroySession, getSessionUser } from "~/lib/auth.server";
import { audit } from "~/lib/db.server";

export async function action({ request, context }: Route.ActionArgs) {
  const u = await getSessionUser(context, request);
  const cookie = await destroySession(context, request);
  if (u) await audit(context, request, u.id, "logout");
  throw redirect("/admin/login", { headers: { "Set-Cookie": cookie } });
}
export const loader = () => redirect("/admin");
