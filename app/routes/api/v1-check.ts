// Kiểm chuẩn bài khoa học trước khi đăng: không ghi gì vào cơ sở dữ liệu
import { z } from "zod";
import type { Route } from "./+types/v1-check";
import { guardApi, TrInput } from "~/lib/api-v1.server";
import { requireScope } from "~/lib/auth.server";
import { checkAll, PaperSchema } from "~/lib/science.server";

const Body = z.object({ paper: PaperSchema.default({}), translations: z.array(TrInput).min(1).max(2) });
export async function action({ request, context }: Route.ActionArgs) {
  await guardApi(context);
  await requireScope(context, request, "content:write");
  const v = Body.safeParse(await request.json().catch(() => null));
  if (!v.success) return Response.json({ error: "invalid", issues: v.error.issues }, { status: 400 });
  const issues = checkAll(v.data.translations, v.data.paper);
  return Response.json({ ok: !issues.some((i) => i.level === "error"), issues });
}
