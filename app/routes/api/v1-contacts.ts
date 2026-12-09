import { z } from "zod";
import type { Route } from "./+types/v1-contacts";
import { requireScope } from "~/lib/auth.server";
import { all, audit, db, run, uid } from "~/lib/db.server";
import { guardApi } from "~/lib/api-v1.server";

export async function loader({ request, context }: Route.LoaderArgs) {
  await guardApi(context);
  await requireScope(context, request, "crm:read");
  const sp = new URL(request.url).searchParams;
  const q = sp.get("q")?.trim();
  const stage = sp.get("stage");
  const rows = await all(db(context),
    `SELECT id, name, email, phone, company, source, stage, tags, notes, ai_summary, created_at, updated_at FROM crm_contacts
     WHERE 1=1 ${q ? "AND (name LIKE ?1 OR email LIKE ?1 OR phone LIKE ?1 OR company LIKE ?1)" : ""} ${stage ? `AND stage = ?${q ? 2 : 1}` : ""}
     ORDER BY updated_at DESC LIMIT 200`, ...[...(q ? [`%${q}%`] : []), ...(stage ? [stage] : [])]);
  return Response.json({ items: rows });
}

const Input = z.object({
  name: z.string().min(1).max(120), email: z.string().email().optional(), phone: z.string().max(30).optional(),
  company: z.string().max(160).optional(), source: z.string().max(40).default("api"), note: z.string().max(5000).optional(),
});

export async function action({ request, context }: Route.ActionArgs) {
  await guardApi(context);
  const p = await requireScope(context, request, "crm:write");
  const parsed = Input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "invalid", issues: parsed.error.issues }, { status: 400 });
  const c = parsed.data;
  const id = uid("ct_");
  await run(db(context), "INSERT INTO crm_contacts (id, name, email, phone, company, source, owner_id) VALUES (?,?,?,?,?,?,?)",
    id, c.name, c.email?.toLowerCase() ?? null, c.phone ?? null, c.company ?? null, c.source, p.user.id);
  if (c.note) await run(db(context), "INSERT INTO crm_activities (id, contact_id, kind, content, user_id) VALUES (?,?, 'note', ?, ?)", uid("ac_"), id, c.note, p.user.id);
  await audit(context, request, p.user.id, "crm.contact.create", "contact", id, { via: p.via });
  return Response.json({ id }, { status: 201 });
}
