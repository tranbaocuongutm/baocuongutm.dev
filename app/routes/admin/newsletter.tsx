// Email marketing: người đăng ký + thư gửi hàng loạt
import { Form, Link, data, useFetcher, useLoaderData, useNavigate, useSearchParams } from "react-router";
import { useEffect, useRef, useState } from "react";
import type { Route } from "./+types/newsletter";
import { requirePerm } from "~/lib/auth.server";
import { all, audit, db, env, now, one, run, uid } from "~/lib/db.server";
import { can } from "~/lib/perms";
import { eraseSubscriber, marketingReady, renderCampaign, sendTest, unsubscribe, type Campaign } from "~/lib/newsletter.server";
import { SEGMENTS, isSegment, segmentsOf, type SubStatus } from "~/lib/newsletter";
import { parseWhen } from "~/lib/vn-when";
import { PageHead, Status, fmtDate } from "~/components/admin/ui";
import { Select, Sheet } from "~/components/ui";
import { actions, useAppDispatch } from "~/store";

const SUB_STATUS: Record<SubStatus, { label: string; tone: string }> = {
  pending: { label: "Chờ xác nhận", tone: "review" },
  active: { label: "Đang nhận", tone: "done" },
  unsubscribed: { label: "Đã huỷ", tone: "archived" },
  bounced: { label: "Thư hỏng", tone: "failed" },
  complained: { label: "Báo rác", tone: "lost" },
};
const CAMP_STATUS: Record<string, { label: string; tone: string }> = {
  draft: { label: "Nháp", tone: "draft" },
  scheduled: { label: "Đã hẹn giờ", tone: "scheduled" },
  sending: { label: "Đang gửi", tone: "open" },
  sent: { label: "Đã gửi xong", tone: "sent" },
  cancelled: { label: "Đã huỷ", tone: "archived" },
  failed: { label: "Gửi lỗi", tone: "failed" },
};
const EVENT_LABEL: Record<string, string> = {
  subscribe: "Đăng ký", confirm: "Xác nhận email", unsubscribe: "Huỷ đăng ký", resubscribe: "Đăng ký lại",
  preferences: "Đổi chủ đề", bounce: "Thư hỏng", erase: "Xoá dữ liệu",
};
const segLabel = (s: string) => (s === "all" ? "Tất cả" : isSegment(s) ? SEGMENTS[s].vi : s);
const SITE = "https://baocuongutm.dev";

type CampRow = Campaign & { sent: number | null; bad: number | null; created_at: number; sent_at: number | null; error: string | null };
type PostOpt = { id: string; title: string; slug: string; excerpt: string | null };
type EventRow = { id: string; type: string; detail: string | null; at: number };

const csvCell = (v: unknown) => {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // chống chèn công thức khi mở bằng Excel
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export async function loader({ request, context }: Route.LoaderArgs) {
  const u = requirePerm(context, "crm.read");
  const d = db(context);
  const sp = new URL(request.url).searchParams;

  if (sp.get("export") === "csv") {
    const rows = await all<{ email: string; name: string | null; segments: string; confirmed_at: number | null }>(d,
      "SELECT email, name, segments, confirmed_at FROM subscribers WHERE status = 'active' ORDER BY created_at");
    const csv = ["email,name,segments,confirmed_at",
      ...rows.map((r) => [r.email, r.name, segmentsOf(r).join(";"), r.confirmed_at ? new Date(r.confirmed_at * 1000).toISOString() : ""].map(csvCell).join(","))].join("\r\n");
    return new Response("﻿" + csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="nguoi-dang-ky-active.csv"', "Cache-Control": "no-store" } });
  }

  const tab = sp.get("tab") === "campaigns" ? "campaigns" : "subs";
  const st = sp.get("st") ?? "";
  const seg = sp.get("seg") ?? "";
  const q = (sp.get("q") ?? "").trim().slice(0, 80);
  const editId = sp.get("edit") ?? "";

  const [byStatus, segCounts, events] = await Promise.all([
    all<{ status: string; n: number }>(d, "SELECT status, COUNT(*) n FROM subscribers GROUP BY status"),
    all<{ seg: string; n: number }>(d, "SELECT j.value seg, COUNT(*) n FROM subscribers s, json_each(s.segments) j WHERE s.status = 'active' GROUP BY j.value"),
    sp.get("events") ? all<EventRow>(d, "SELECT id, type, detail, at FROM subscriber_events WHERE subscriber_id = ? ORDER BY at DESC LIMIT 50", sp.get("events")) : Promise.resolve([] as EventRow[]),
  ]);
  const cnt = (s: string) => byStatus.find((r) => r.status === s)?.n ?? 0;
  const segN = (s: string) => segCounts.find((r) => r.seg === s)?.n ?? 0;
  const active = cnt("active"), unsub = cnt("unsubscribed");
  const stats = { active, pending: cnt("pending"), unsub, owner: segN("owner"), gamer: segN("gamer"), rate: active + unsub ? Math.round((unsub / (active + unsub)) * 1000) / 10 : 0 };

  let subs: { id: string; email: string; name: string | null; status: SubStatus; segments: string; source: string | null; confirmed_at: number | null; created_at: number }[] = [];
  let camps: CampRow[] = [];
  let editing: Campaign | null = null;
  let posts: PostOpt[] = [];
  if (tab === "subs") {
    const w: string[] = [], a: unknown[] = [];
    if (st in SUB_STATUS) { w.push("status = ?"); a.push(st); }
    if (isSegment(seg)) { w.push("EXISTS (SELECT 1 FROM json_each(segments) j WHERE j.value = ?)"); a.push(seg); }
    if (q) { w.push("(email LIKE ? OR name LIKE ?)"); a.push(`%${q}%`, `%${q}%`); }
    subs = await all(d, `SELECT id, email, name, status, segments, source, confirmed_at, created_at FROM subscribers ${w.length ? "WHERE " + w.join(" AND ") : ""} ORDER BY created_at DESC LIMIT 200`, ...a);
  } else {
    camps = await all<CampRow>(d, `SELECT c.*, (SELECT COUNT(*) FROM email_sends e WHERE e.campaign_id = c.id AND e.status = 'sent') sent,
      (SELECT COUNT(*) FROM email_sends e WHERE e.campaign_id = c.id AND e.status = 'failed') bad FROM email_campaigns c ORDER BY c.created_at DESC LIMIT 100`);
    if (editId && editId !== "new") editing = camps.find((c) => c.id === editId) ?? await one<Campaign>(d, "SELECT * FROM email_campaigns WHERE id = ?", editId);
    if (editId) posts = await all<PostOpt>(d, `SELECT p.id, t.title, t.slug, t.excerpt FROM posts p JOIN post_translations t ON t.post_id = p.id AND t.lang = 'vi'
      WHERE p.type = 'post' AND p.status = 'published' ORDER BY p.published_at DESC LIMIT 100`);
  }
  return { tab, st, seg, q, editId, subs, camps, editing, posts, stats, events, ready: marketingReady(env(context)), canWrite: can(u.role, "crm.write"), myEmail: u.email };
}

const bad = (error: string, status = 400) => data({ error }, { status });

export async function action({ request, context }: Route.ActionArgs) {
  const u = requirePerm(context, "crm.write");
  const f = await request.formData();
  const intent = String(f.get("intent"));
  const d = db(context);
  const e = env(context);
  const id = String(f.get("id") ?? "");

  if (intent === "unsub" || intent === "erase") {
    const s = await one<{ email: string }>(d, "SELECT email FROM subscribers WHERE id = ?", id);
    if (!s) return bad("Không tìm thấy người đăng ký", 404);
    if (intent === "unsub") {
      const cur = await one<{ status: string }>(d, "SELECT status FROM subscribers WHERE id = ?", id);
      if (cur?.status === "complained" || cur?.status === "bounced") return bad("Người này đã bị chặn (báo rác / thư hỏng), không cần huỷ", 400);
      await unsubscribe(e, id, "admin", `Quản trị viên ${u.email} huỷ`);
      await audit(context, request, u.id, "newsletter.unsubscribe", "subscriber", id);
      return { ok: true, message: `Đã huỷ đăng ký ${s.email}` };
    }
    await eraseSubscriber(e, id);
    await audit(context, request, u.id, "newsletter.erase", "subscriber", id);
    return { ok: true, message: "Đã xoá vĩnh viễn dữ liệu người đăng ký" };
  }

  // ── chiến dịch ──
  const fields = () => {
    const segment = String(f.get("segment"));
    return {
      name: String(f.get("name") ?? "").trim().slice(0, 120),
      segment: segment as Campaign["segment"],
      subject: String(f.get("subject") ?? "").trim().slice(0, 200),
      preheader: String(f.get("preheader") ?? "").trim().slice(0, 200) || null,
      body_md: String(f.get("body_md") ?? "").slice(0, 100_000),
      post_id: String(f.get("post_id") ?? "") || null,
    };
  };
  const existing = id ? await one<Campaign & { error: string | null }>(d, "SELECT * FROM email_campaigns WHERE id = ?", id) : null;
  const editable = (c: Campaign | null) => !c || c.status === "draft" || c.status === "failed";

  if (intent === "cancel") {
    if (!existing || existing.status !== "scheduled") return bad("Chiến dịch không ở trạng thái hẹn giờ");
    await run(d, "UPDATE email_campaigns SET status = 'draft', scheduled_at = NULL, updated_at = ? WHERE id = ? AND status = 'scheduled'", now(), id);
    await audit(context, request, u.id, "newsletter.campaign_unschedule", "campaign", id);
    return { ok: true, message: "Đã huỷ hẹn, chiến dịch về nháp" };
  }
  if (!["save", "preview", "test", "schedule", "now"].includes(intent)) return bad("Thao tác không hợp lệ");
  if (id && !existing) return bad("Không tìm thấy chiến dịch", 404);
  if (!editable(existing)) return bad("Chiến dịch đã hẹn giờ hoặc đã gửi, không sửa được");
  const c = fields();
  if (c.segment !== "all" && !isSegment(c.segment)) return bad("Chủ đề nhắm tới không hợp lệ", 400);

  if (intent === "preview" || intent === "test") {
    if (!c.subject || !c.body_md.trim()) return bad("Cần có tiêu đề thư và nội dung");
    const draft = { ...c, id: id || "preview", status: "draft", scheduled_at: null } as Campaign;
    if (intent === "preview") {
      const r = await renderCampaign(e, draft, { id: "preview", name: "Bạn", email: "ban@example.com", lang: "vi" });
      return { preview: r.html, subject: r.subject };
    }
    const r = await sendTest(e, draft, u.email);
    if (!r.ok) return bad(`Gửi thử lỗi: ${(r as { error?: string }).error ?? "không rõ"}`, 502);
    await audit(context, request, u.id, "newsletter.campaign_test", "campaign", id || undefined);
    return { ok: true, message: `Đã gửi thử tới ${u.email}` };
  }

  if (!c.name) return bad("Nhập tên chiến dịch");
  let at: number | null = null;
  if (intent === "schedule" || intent === "now") {
    if (!marketingReady(e)) return bad("Chưa bật dịch vụ gửi thư hàng loạt — nhắn quản trị kỹ thuật để bật.", 400);
    if (!c.subject || !c.body_md.trim()) return bad("Cần có tiêu đề thư và nội dung trước khi gửi");
    const t = now();
    if (intent === "now") at = t;
    else {
      const w = parseWhen(String(f.get("when") ?? ""), t);
      if (!w) return bad("Không hiểu thời gian hẹn. Thử: “mai 8h”, “15/12 9:00”, “+2h”");
      if (w.repeat) return bad("Chiến dịch chỉ gửi một lần, không hỗ trợ lặp");
      if (w.at < t - 60) return bad("Thời gian hẹn đã qua");
      at = Math.max(w.at, t);
    }
    const n = await one<{ n: number }>(d, c.segment === "all" ? "SELECT COUNT(*) n FROM subscribers WHERE status = 'active'"
      : "SELECT COUNT(*) n FROM subscribers s WHERE s.status = 'active' AND EXISTS (SELECT 1 FROM json_each(s.segments) j WHERE j.value = ?)", ...(c.segment === "all" ? [] : [c.segment]));
    if (!n?.n) return bad("Chưa có người đang nhận thuộc chủ đề này");
  }
  const status = at ? "scheduled" : existing?.status ?? "draft";
  if (existing) {
    const r = await run(d, "UPDATE email_campaigns SET name=?, segment=?, subject=?, preheader=?, body_md=?, post_id=?, status=?, scheduled_at=?, error=?, updated_at=? WHERE id=? AND status IN ('draft','failed')",
      c.name, c.segment, c.subject, c.preheader, c.body_md, c.post_id, status, at, at ? null : existing.error, now(), id);
    if (!r.meta.changes) return bad("Chiến dịch vừa đổi trạng thái (đang gửi?), tải lại trang", 409);
  } else {
    const nid = uid("ec_");
    await run(d, "INSERT INTO email_campaigns (id, name, segment, subject, preheader, body_md, post_id, status, scheduled_at, created_by) VALUES (?,?,?,?,?,?,?,?,?,?)",
      nid, c.name, c.segment, c.subject, c.preheader, c.body_md, c.post_id, status, at, u.id);
    await audit(context, request, u.id, at ? "newsletter.campaign_schedule" : "newsletter.campaign_create", "campaign", nid, at ? { at } : undefined);
    return { ok: true, message: at ? "Đã hẹn giờ gửi" : "Đã tạo chiến dịch", id: nid, done: true };
  }
  await audit(context, request, u.id, at ? "newsletter.campaign_schedule" : "newsletter.campaign_update", "campaign", id, at ? { at } : undefined);
  return { ok: true, message: at ? (intent === "now" ? "Đã xếp lịch gửi ngay (hệ thống gửi dần theo từng lượt)" : "Đã hẹn giờ gửi") : "Đã lưu chiến dịch", id, done: !!at };
}

export const meta = () => [{ title: "Email marketing — CMS" }];

type R = { ok?: boolean; message?: string; error?: string; id?: string; preview?: string; done?: boolean };

function useFetcherToast(f: { state: string; data?: unknown }) {
  const dispatch = useAppDispatch();
  const r = f.data as R | undefined;
  const last = useRef<unknown>(null);
  useEffect(() => {
    if (f.state !== "idle" || !r || last.current === r) return;
    last.current = r;
    if (r.error) dispatch(actions.toast("error", r.error));
    else if (r.ok) dispatch(actions.toast("ok", r.message ?? "Đã lưu"));
  }, [r, f.state, dispatch]);
}

export default function Newsletter() {
  const L = useLoaderData<typeof loader>();
  const [sp] = useSearchParams();
  const link = (extra: Record<string, string | null>) => {
    const n = new URLSearchParams(sp);
    for (const [k, v] of Object.entries(extra)) v === null ? n.delete(k) : n.set(k, v);
    return `?${n}`;
  };
  void link;
  const s = L.stats;
  const cards: [string, string | number, string?][] = [
    ["Đang nhận", s.active], ["Chờ xác nhận", s.pending], ["Đã huỷ", s.unsub],
    ["Chủ quán", s.owner], ["Cộng đồng game", s.gamer], ["Tỉ lệ huỷ", `${s.rate}%`, "Số người đã huỷ trên tổng số người từng nhận"],
  ];
  return (
    <>
      <PageHead title="Email marketing">
        {L.tab === "subs" && <a className="btn min-h-11" href="?export=csv" download>Tải danh sách về máy</a>}
      </PageHead>
      {!L.ready && (
        <div role="alert" className="mb-3 sm:mb-4 rounded-2xl border border-warning/50 bg-warning/15 p-3 sm:p-4 text-sm font-medium text-ink">
          Chưa bật dịch vụ gửi thư hàng loạt — nhắn quản trị kỹ thuật để bật.
        </div>
      )}
      <div className="mb-3 sm:mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {cards.map(([l, v, hint]) => (
          <div key={l} className="card p-3" title={hint}>
            <div className="text-xs text-muted">{l}</div>
            <div className="text-xl font-semibold tabular-nums">{v}</div>
          </div>
        ))}
      </div>
      <div className="mb-3 sm:mb-4 seg inline-flex">
        {([["subs", "Người đăng ký"], ["campaigns", "Thư đã soạn"]] as const).map(([k, l]) => (
          <Link key={k} to={`?tab=${k}`} className={`inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-medium ${L.tab === k ? "bg-paper shadow-sm" : "text-ink/80"}`}>{l}</Link>
        ))}
      </div>
      {L.tab === "subs" ? <Subs /> : <Campaigns />}
    </>
  );
}

function Subs() {
  const L = useLoaderData<typeof loader>();
  const ev = useFetcher<typeof loader>();
  const [open, setOpen] = useState<string | null>(null);
  const showLog = (id: string) => { setOpen(id); ev.load(`?tab=subs&events=${encodeURIComponent(id)}`); };
  const events = (ev.data?.events ?? []) as EventRow[];
  return (
    <>
      <Form className="mb-3 sm:mb-4 grid gap-2 sm:grid-cols-[1fr_auto_auto_auto]">
        <input type="hidden" name="tab" value="subs" />
        <input className="input" type="search" enterKeyHint="search" name="q" defaultValue={L.q} placeholder="Tìm theo email hoặc tên" />
        <Select name="st" label="Tình trạng" defaultValue={L.st} wrapClassName="w-full sm:w-44"
          options={[{ value: "", label: "Mọi tình trạng" }, ...Object.entries(SUB_STATUS).map(([value, v]) => ({ value, label: v.label }))]} />
        <Select name="seg" label="Nhóm người nhận" defaultValue={L.seg} wrapClassName="w-full sm:w-44"
          options={[{ value: "", label: "Mọi nhóm" }, ...Object.entries(SEGMENTS).map(([value, v]) => ({ value, label: v.vi }))]} />
        <button className="btn min-h-11">Lọc</button>
      </Form>
      <p className="mb-3 text-xs text-muted">
        Người đăng ký tự điền form trên web và xác nhận qua email.
      </p>
      <div className="grid gap-2">
        {L.subs.map((r) => <SubCard key={r.id} r={r} canWrite={L.canWrite} onLog={() => showLog(r.id)} />)}
        {!L.subs.length && <div className="card p-7 text-center text-muted">Không có người đăng ký phù hợp.</div>}
        {L.subs.length >= 200 && <p className="text-center text-xs text-muted">Hiển thị 200 người mới nhất — dùng ô tìm kiếm để thu hẹp.</p>}
      </div>
      <Sheet open={open !== null} onClose={() => setOpen(null)} title="Lịch sử của người này">
        <div className="grid gap-2 p-4 text-sm">
          {ev.state === "loading" && <p className="text-muted">Đang tải…</p>}
          {ev.state !== "loading" && !events.length && <p className="text-muted">Chưa có gì.</p>}
          {events.map((e) => (
            <div key={e.id} className="rounded-xl border border-line p-3">
              <div className="flex justify-between gap-2"><b className="font-medium">{EVENT_LABEL[e.type] ?? e.type}</b><span className="text-xs text-muted">{fmtDate(e.at)}</span></div>
              {e.detail && <pre className="mt-1 whitespace-pre-wrap break-words font-sans text-xs text-muted">{e.detail}</pre>}
            </div>
          ))}
        </div>
      </Sheet>
    </>
  );
}

function SubCard({ r, canWrite, onLog }: { r: ReturnType<typeof useLoaderData<typeof loader>>["subs"][number]; canWrite: boolean; onLog: () => void }) {
  const f = useFetcher();
  useFetcherToast(f);
  const st = SUB_STATUS[r.status];
  const act = (intent: string, msg: string) => { if (confirm(msg)) f.submit({ intent, id: r.id }, { method: "post" }); };
  return (
    <div className="card min-w-0 p-3 sm:p-4 grid gap-2 sm:grid-cols-[1fr_auto] sm:items-center">
      <div className="min-w-0">
        <div className="min-w-0 break-all font-medium">{r.email}</div>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
          <Status s={st.tone} label={st.label} />
          {r.name && <span>{r.name}</span>}
          {segmentsOf(r).map((g) => <span key={g} className="badge">{SEGMENTS[g].vi}</span>)}
          <span>Đăng ký {fmtDate(r.created_at)}</span>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn min-h-11" onClick={onLog}>Xem lịch sử</button>
        {canWrite && (r.status === "active" || r.status === "pending") && (
          <button type="button" className="btn min-h-11" disabled={f.state !== "idle"} onClick={() => act("unsub", `Huỷ đăng ký ${r.email}? Người này sẽ không nhận thư nữa.`)}>Huỷ đăng ký</button>
        )}
        {canWrite && (
          <button type="button" className="btn btn-danger min-h-11" disabled={f.state !== "idle"}
            onClick={() => act("erase", `XOÁ VĨNH VIỄN mọi thông tin của ${r.email}? Không thể hoàn tác.`)}>Xoá hẳn</button>
        )}
      </div>
    </div>
  );
}

function Campaigns() {
  const L = useLoaderData<typeof loader>();
  if (L.editId && (L.editId === "new" || L.editing)) return <Editor key={L.editId} />;
  return (
    <>
      {L.canWrite && <div className="mb-3"><Link className="btn btn-primary min-h-11" to="?tab=campaigns&edit=new">Soạn thư mới</Link></div>}
      {L.editId && !L.editing && <p className="mb-3 text-sm text-danger">Không tìm thấy thư này.</p>}
      <div className="grid gap-2">
        {L.camps.map((c) => {
          const st = CAMP_STATUS[c.status] ?? { label: c.status, tone: "draft" };
          return (
            <Link key={c.id} to={`?tab=campaigns&edit=${c.id}`} className="card p-3 sm:p-4 grid gap-1 hover:bg-fill/50">
              <div className="min-w-0 break-words font-medium">{c.name}</div>
              <div className="flex flex-wrap items-center gap-2">
                <Status s={st.tone} label={st.label} />
                <span className="badge">{segLabel(c.segment)}</span>
              </div>
              <div className="truncate text-sm text-muted">{c.subject}</div>
              <div className="flex flex-wrap gap-x-3 text-xs text-muted">
                <span>Đã gửi {c.sent ?? 0}</span>
                {!!c.bad && <span className="text-danger">Không gửi được {c.bad}</span>}
                <span>{c.sent_at ? `Xong ${fmtDate(c.sent_at)}` : c.scheduled_at ? `Hẹn ${fmtDate(c.scheduled_at)}` : `Tạo ${fmtDate(c.created_at)}`}</span>
              </div>
            </Link>
          );
        })}
        {!L.camps.length && <div className="card p-7 text-center text-muted">Chưa có chiến dịch nào.</div>}
      </div>
    </>
  );
}

function Editor() {
  const L = useLoaderData<typeof loader>();
  const c = L.editing;
  const navigate = useNavigate();
  const f = useFetcher();
  const pv = useFetcher();
  const cancel = useFetcher();
  useFetcherToast(f); useFetcherToast(pv); useFetcherToast(cancel);
  const form = useRef<HTMLFormElement>(null);
  const locked = !!c && c.status !== "draft" && c.status !== "failed";
  const ro = locked || !L.canWrite;
  const [segment, setSegment] = useState<string>(c?.segment ?? "all");
  const [subject, setSubject] = useState(c?.subject ?? "");
  const [pre, setPre] = useState(c?.preheader ?? "");
  const [body, setBody] = useState(c?.body_md ?? "");
  const [postId, setPostId] = useState(c?.post_id ?? "");
  const [when, setWhen] = useState("");
  const total = segment === "all" ? L.stats.active : segment === "owner" ? L.stats.owner : L.stats.gamer;
  const promo = subject.startsWith("[QC] ");
  const r = f.data as R | undefined;
  const busy = f.state !== "idle" || pv.state !== "idle";

  useEffect(() => {
    if (f.state !== "idle" || !r?.ok || !r.id) return;
    if (!c || r.done) navigate(`?tab=campaigns&edit=${r.id}`, { replace: true });
  }, [r, f.state]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = (fx: typeof f, intent: string, extra?: Record<string, string>) => {
    if (!form.current) return;
    const fd = new FormData(form.current);
    fd.set("intent", intent);
    for (const [k, v] of Object.entries(extra ?? {})) fd.set(k, v);
    if (c) fd.set("id", c.id);
    fx.submit(fd, { method: "post" });
  };
  const fromPost = (pid: string) => {
    setPostId(pid);
    const p = L.posts.find((x) => x.id === pid);
    if (!p) return;
    setSubject((promo ? "[QC] " : "") + p.title);
    setPre(p.excerpt ?? "");
    setBody(`Chào {name},\n\n${p.excerpt ?? p.title}\n\n[Đọc tiếp](${SITE}/blog/${p.slug})\n`);
  };
  const pvData = pv.data as { preview?: string; subject?: string } | undefined;
  const cs = c ? CAMP_STATUS[c.status] ?? CAMP_STATUS.draft : null;

  return (
    <div className="grid gap-3 sm:gap-4 lg:grid-cols-2">
      <div className="card p-3 sm:p-5 grid gap-3 content-start">
        <div className="flex flex-wrap items-center gap-2">
          <Link to="?tab=campaigns" className="inline-flex min-h-11 items-center text-sm font-medium text-accent">‹ Thư đã soạn</Link>
          {cs && <Status s={cs.tone} label={cs.label} />}
        </div>
        {c?.status === "failed" && <p className="rounded-xl bg-danger/10 p-3 text-sm text-danger">Lần gửi trước không thành công.</p>}
        {locked && <p className="rounded-xl bg-fill/60 p-3 text-sm">Thư {c!.status === "scheduled" ? `đã hẹn giờ ${fmtDate(c!.scheduled_at)}` : c!.status === "sending" ? "đang gửi" : "đã gửi xong"} nên không sửa được{c!.status === "scheduled" ? " — huỷ hẹn để sửa lại." : "."}</p>}
        <form ref={form} className="grid gap-3" onSubmit={(e) => { e.preventDefault(); if (!ro) submit(f, "save"); }}>
          <fieldset disabled={ro} className="grid gap-3 min-w-0">
            <label className="field">Tên thư (chỉ mình bạn thấy)<input className="input" name="name" defaultValue={c?.name ?? ""} maxLength={120} required placeholder="Thư tháng 12" /></label>
            <div className="field">Gửi cho
              <Select name="segment" label="Nhóm người nhận" value={segment} onChange={setSegment} disabled={ro}
                options={[{ value: "owner", label: "Chủ quán" }, { value: "gamer", label: "Cộng đồng game" }, { value: "all", label: "Tất cả" }]} />
              <span className="text-xs text-muted">Sẽ gửi tới <b className="text-ink">{total}</b> người.</span>
            </div>
            <label className="field">Tiêu đề thư<input className="input" name="subject" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={200} required placeholder="Ưu đãi tháng 12 cho quán của bạn" /></label>
            <label className="field">Nội dung thư
              <textarea className="input min-h-60 text-base" name="body_md" value={body} onChange={(e) => setBody(e.target.value)} rows={12} placeholder="Chào {name}, ..." />
              <span className="text-xs text-muted">Gõ {"{name}"} để chèn tên người nhận.</span>
            </label>
            <details className="rounded-xl border border-line px-3">
              <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-accent">Tuỳ chọn thêm</summary>
              <div className="grid gap-3 pb-3">
                <div className="field">Lấy nội dung từ bài viết (không bắt buộc)
                  <Select name="post_id" label="Bài đã đăng" value={postId} onChange={fromPost} disabled={ro} placeholder="Không dùng bài"
                    options={[{ value: "", label: "Không dùng bài" }, ...L.posts.map((p) => ({ value: p.id, label: p.title }))]} />
                </div>
                <label className="field">Dòng xem trước (không bắt buộc)<input className="input" name="preheader" value={pre} onChange={(e) => setPre(e.target.value)} maxLength={200} placeholder="Hiện bên cạnh tiêu đề trong hộp thư" /></label>
                <label className="flex min-h-11 items-center gap-2 text-sm">
                  <input type="checkbox" className="size-5 accent-accent" checked={promo} disabled={ro}
                    onChange={(e) => setSubject((v) => e.target.checked ? "[QC] " + v.replace(/^\[QC\]\s*/, "") : v.replace(/^\[QC\]\s*/, ""))} />
                  <span>Đây là thư quảng cáo (thêm chữ [QC] vào tiêu đề)</span>
                </label>
              </div>
            </details>
          </fieldset>
        </form>
        {L.canWrite && !locked && (
          <div className="grid gap-3">
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn btn-primary min-h-11" disabled={busy} onClick={() => form.current?.reportValidity() && submit(f, "save")}>Lưu nháp</button>
              <button type="button" className="btn min-h-11" disabled={busy} onClick={() => submit(pv, "preview")}>Xem trước</button>
              <button type="button" className="btn min-h-11 max-w-full" disabled={busy} onClick={() => submit(f, "test")}><span className="truncate">Gửi thử cho tôi</span></button>
            </div>
            <p className="-mt-1 break-all text-xs text-muted">Thư thử gửi tới {L.myEmail}</p>
            <div className="grid gap-2 rounded-2xl border border-line p-3">
              <label className="field">Hẹn giờ gửi
                <input className="input" value={when} onChange={(e) => setWhen(e.target.value)} placeholder="Vd: mai 8h, 15/12 9:00" disabled={!L.ready} />
              </label>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn min-h-11" disabled={busy || !L.ready || !when.trim()}
                  onClick={() => form.current?.reportValidity() && submit(f, "schedule", { when })}>Hẹn giờ</button>
                <button type="button" className="btn btn-primary min-h-11" disabled={busy || !L.ready || total === 0}
                  onClick={() => { if (form.current?.reportValidity() && confirm(`Gửi ngay cho ${total} người?`)) submit(f, "now"); }}>Gửi ngay</button>
              </div>
              {!L.ready && <p className="text-xs text-warning">Chưa gửi hàng loạt được. Vẫn soạn và gửi thử được.</p>}
            </div>
          </div>
        )}
        {L.canWrite && c?.status === "scheduled" && (
          <button type="button" className="btn btn-danger min-h-11 justify-self-start" disabled={cancel.state !== "idle"}
            onClick={() => { if (confirm("Huỷ hẹn giờ gửi? Chiến dịch sẽ về nháp.")) cancel.submit({ intent: "cancel", id: c.id }, { method: "post" }); }}>Huỷ hẹn</button>
        )}
      </div>
      <div className="card p-3 sm:p-5 grid gap-2 content-start">
        <h2 className="font-semibold">Xem trước</h2>
        {pvData?.preview ? (
          <>
            <p className="text-xs text-muted">Tiêu đề: {pvData.subject}</p>
            <iframe title="Xem trước thư" sandbox="" srcDoc={pvData.preview} className="h-[70dvh] w-full rounded-xl border border-line bg-white" />
          </>
        ) : <p className="py-10 text-center text-sm text-muted">Bấm “Xem trước” để xem thư như người nhận thấy.</p>}
      </div>
    </div>
  );
}
