import { Form, useLoaderData, data } from "react-router";
import type { Route } from "./+types/modules";
import { requirePerm } from "~/lib/auth.server";
import { all, audit, db, now, run } from "~/lib/db.server";
import { PageHead, useActionToast } from "~/components/admin/ui";

const INFO: Record<string, { name: string; desc: string }> = {
  blog: { name: "Blog", desc: "Bài viết đa ngôn ngữ, chuyên mục, tag, hẹn giờ, RSS, sitemap." },
  posters: { name: "Poster", desc: "Bộ poster dạng truyện tranh cuộn ngang trên trang chủ." },
  crm: { name: "CRM", desc: "Danh bạ khách, pipeline deal, hoạt động, nhắc việc." },
  contact: { name: "Form liên hệ", desc: "Form trên trang chủ, tự tạo lead trong CRM." },
  ai: { name: "Trợ lý AI", desc: "Workers AI: viết nháp, dịch, SEO, tóm tắt khách, soạn tin trả lời." },
  api: { name: "API & AI agent", desc: "REST /api/v1 với Bearer token có phạm vi, llms.txt cho mô hình AI." },
};

export async function loader({ context }: Route.LoaderArgs) {
  requirePerm(context, "modules.write");
  return { modules: await all<{ key: string; enabled: number; settings: string }>(db(context), "SELECT * FROM modules ORDER BY key") };
}

export async function action({ request, context }: Route.ActionArgs) {
  const u = requirePerm(context, "modules.write");
  const f = await request.formData();
  const key = String(f.get("key"));
  let settings: unknown;
  try { settings = JSON.parse(String(f.get("settings") || "{}")); } catch { return data({ error: "Cài đặt JSON sai" }, { status: 400 }); }
  if (typeof settings !== "object" || Array.isArray(settings)) return data({ error: "Cài đặt phải là object" }, { status: 400 });
  await run(db(context), "UPDATE modules SET enabled = ?, settings = ?, updated_at = ? WHERE key = ?", f.get("enabled") === "on" ? 1 : 0, JSON.stringify(settings), now(), key);
  await audit(context, request, u.id, "module.update", "module", key, { enabled: f.get("enabled") === "on" });
  return { ok: true };
}

export const meta = () => [{ title: "Module — CMS" }];

export default function Modules() {
  const { modules } = useLoaderData<typeof loader>();
  useActionToast();
  return (
    <>
      <PageHead title="Module" />
      <div className="grid gap-4 md:grid-cols-2">
        {modules.map((m) => (
          <Form key={m.key + m.enabled + m.settings} method="post" className="card p-4 grid gap-2">
            <input type="hidden" name="key" value={m.key} />
            <div className="flex items-center gap-3">
              <h2 className="text-lg font-extrabold mr-auto">{INFO[m.key]?.name ?? m.key}</h2>
              <label className="flex items-center gap-2 font-bold"><input type="checkbox" name="enabled" defaultChecked={!!m.enabled} className="w-5 h-5" /> Bật</label>
            </div>
            <p className="text-sm text-muted font-semibold">{INFO[m.key]?.desc}</p>
            <textarea className="input font-mono text-xs !min-h-16" name="settings" defaultValue={JSON.stringify(JSON.parse(m.settings), null, 1)} spellCheck={false} />
            <button className="btn btn-sm justify-self-start">Lưu</button>
          </Form>
        ))}
      </div>
    </>
  );
}
