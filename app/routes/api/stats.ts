import type { Route } from "./+types/stats";
import { getSessionUser } from "~/lib/auth.server";
import { all, db, one } from "~/lib/db.server";
import { can } from "~/lib/perms";

export async function loader({ request, context }: Route.LoaderArgs) {
  const u = await getSessionUser(context, request);
  if (!u || !can(u.role, "dashboard")) return Response.json({ error: "unauthorized" }, { status: 401 });
  const d = db(context);
  const [posts, contacts, deals, media, activities, leadsWeek] = await Promise.all([
    all<{ status: string; n: number }>(d, "SELECT status, COUNT(*) n FROM posts GROUP BY status"),
    can(u.role, "crm.read") ? all<{ stage: string; n: number }>(d, "SELECT stage, COUNT(*) n FROM crm_contacts GROUP BY stage") : [],
    can(u.role, "crm.read") ? all<{ stage: string; n: number; total: number }>(d, "SELECT stage, COUNT(*) n, COALESCE(SUM(value),0) total FROM crm_deals GROUP BY stage") : [],
    one<{ n: number; bytes: number }>(d, "SELECT COUNT(*) n, COALESCE(SUM(size),0) bytes FROM media"),
    can(u.role, "crm.read") ? all<{ id: string; kind: string; content: string; created_at: number; contact_id: string; name: string }>(d,
      "SELECT a.id, a.kind, a.content, a.created_at, a.contact_id, c.name FROM crm_activities a JOIN crm_contacts c ON c.id = a.contact_id ORDER BY a.created_at DESC LIMIT 8") : [],
    can(u.role, "crm.read") ? all<{ day: string; n: number }>(d,
      "SELECT strftime('%d/%m', created_at, 'unixepoch', '+7 hours') day, COUNT(*) n FROM crm_contacts WHERE created_at > unixepoch() - 14*86400 GROUP BY day ORDER BY MIN(created_at)") : [],
  ]);
  return Response.json({ posts, contacts, deals, media, activities, leadsWeek });
}
