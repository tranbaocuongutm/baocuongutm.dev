// /admin/tg/site — Cài đặt website ← app/routes/admin/settings.tsx (intent: site, tg-setup/test/events/reply, seo, seo-ping, category)
// Tab con nằm trên URL: ?tab=site|tg|seo|cats. Không có nút ngắt kết nối Telegram (theo yêu cầu).
import { useState } from "react";
import { Bot, ExternalLink, Plus, Send, Share2, Trash2 } from "lucide-react";
import { useSearchParams } from "react-router";
import { fmtDateTime } from "~/lib/time";
import { confirmTg, tg as tgApp, useAdmAction, useAdmQuery } from "~/components/tg/core";
import { Badge, Btn, Card, Field, Group, List, MainAction, Note, QueryView, Screen, Select, Seg, SkForm, Switch } from "~/components/tg/ui";

type Soc = { kind: string; url: string };
type Data = {
  tg: { hasToken: boolean; bot: string | null; chatName: string | null; linked: boolean; events: { contact: boolean; email: boolean; login: boolean }; reply: string; strangerReply: boolean; defaultReply: string; link: string | null };
  site: { name?: string; handle?: string; bio?: { vi?: string; en?: string }; chips?: { vi?: string[]; en?: string[] }; socials?: Soc[] };
  seo: { verify: Record<string, string>; lastPing: { at: number; count: number; status: number } | null; key: boolean };
  cats: { id: string; slug: string; name: { vi?: string; en?: string } }[];
};
type Tab = "site" | "tg" | "seo" | "cats";
const TABS: { value: Tab; label: string }[] = [{ value: "site", label: "Hồ sơ trang" }, { value: "tg", label: "Telegram" }, { value: "seo", label: "Google" }, { value: "cats", label: "Chuyên mục" }];

const SOCIALS = [["github", "GitHub"], ["facebook", "Facebook"], ["zalo", "Zalo"], ["tiktok", "TikTok"], ["youtube", "YouTube"], ["x", "X (Twitter)"]].map(([value, label]) => ({ value, label }));
const VERIFY = [["google", "Google"], ["bing", "Bing"], ["yandex", "Yandex"], ["naver", "Naver"], ["baidu", "Baidu"], ["coccoc", "Cốc Cốc"], ["pinterest", "Pinterest"], ["facebook", "Facebook"]];
const IN = "input w-full rounded-xl bg-paper";
const HANDLE = /^[\w.]{1,40}$/;
const URL_OK = /^https?:\/\/\S+$/;
type Msg = { message?: string };

export default function SiteScreen() {
  const [sp, setSp] = useSearchParams();
  const raw = sp.get("tab");
  const tab: Tab = TABS.some((t) => t.value === raw) ? (raw as Tab) : "site";
  const q = useAdmQuery<Data>("settings");
  return (
    <Screen title="Cài đặt website" back>
      <Seg value={tab} options={TABS} onChange={(v) => setSp((p) => { const n = new URLSearchParams(p); n.set("tab", v); return n; }, { replace: true })} />
      <QueryView q={q} skeleton={<SkForm n={4} />}>
        {(d) => (tab === "site" ? <SiteForm d={d} /> : tab === "tg" ? <TgForm d={d} /> : tab === "seo" ? <SeoForm d={d} /> : <CatsForm d={d} />)}
      </QueryView>
    </Screen>
  );
}

// ───────── Hồ sơ trang ─────────
function SiteForm({ d }: { d: Data }) {
  const s = d.site;
  const init = { name: s.name ?? "", handle: s.handle ?? "", bvi: s.bio?.vi ?? "", ben: s.bio?.en ?? "", cvi: (s.chips?.vi ?? []).join(", "), cen: (s.chips?.en ?? []).join(", ") };
  const [f, setF] = useState(init);
  const [soc, setSoc] = useState<Soc[]>(s.socials ?? []);
  const save = useAdmAction<Msg>("settings", { refresh: ["settings"], ok: "Đã lưu thông tin trang" });
  const dirty = JSON.stringify(f) !== JSON.stringify(init) || JSON.stringify(soc) !== JSON.stringify(s.socials ?? []);
  const bad = !f.name.trim() || !HANDLE.test(f.handle.trim()) || soc.some((x) => !URL_OK.test(x.url.trim()));
  const submit = () => {
    if (bad || save.isPending) return;
    save.mutate({ form: { intent: "site", name: f.name.trim(), handle: f.handle.trim(), "bio.vi": f.bvi, "bio.en": f.ben, "chips.vi": f.cvi, "chips.en": f.cen, socials: soc.map((x) => `${x.kind} ${x.url.trim()}`).join("\n") } });
  };
  const set = (k: keyof typeof init) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <>
      <Field label="Tên trang"><input className={IN} value={f.name} maxLength={80} placeholder="Ví dụ: Quán Cà Phê Nhà" onChange={set("name")} /></Field>
      <Field label="Tên ngắn" hint="Chỉ dùng chữ, số, dấu chấm và gạch dưới.">
        <input className={IN} value={f.handle} maxLength={40} autoCapitalize="off" autoCorrect="off" placeholder="Ví dụ: quancafenha" onChange={set("handle")} />
      </Field>
      <Field label="Giới thiệu" hint="Bọc chữ trong ** ** để in đậm."><textarea className={IN} rows={4} maxLength={400} value={f.bvi} onChange={set("bvi")} /></Field>
      <Field label="Nhãn ngắn dưới tên" hint="Cách nhau bằng dấu phẩy, tối đa 8 nhãn."><input className={IN} value={f.cvi} placeholder="Ví dụ: cà phê, bánh ngọt" onChange={set("cvi")} /></Field>
      <Group title="Mạng xã hội">
        {soc.length > 0 && (
          <List className="mb-2">
            {soc.map((x, i) => (
              <div key={i} className="grid gap-2 p-3">
                <div className="flex items-center gap-2">
                  <div className="min-w-0 flex-1"><Select label="Chọn mạng xã hội" value={x.kind} options={SOCIALS} onChange={(v) => setSoc(soc.map((y, j) => (j === i ? { ...y, kind: v } : y)))} /></div>
                  <button type="button" aria-label="Xoá liên kết" onClick={() => setSoc(soc.filter((_, j) => j !== i))} className="grid size-11 shrink-0 place-items-center rounded-xl text-danger active:bg-fill"><Trash2 size={18} /></button>
                </div>
                <input className="input w-full rounded-xl bg-bg" value={x.url} inputMode="url" autoCapitalize="off" autoCorrect="off" aria-label="Liên kết" placeholder="https://facebook.com/ten-ban"
                  onChange={(e) => setSoc(soc.map((y, j) => (j === i ? { ...y, url: e.target.value } : y)))} />
                {x.url.trim() && !URL_OK.test(x.url.trim()) && <span className="px-1 text-[12px] text-danger">Liên kết cần bắt đầu bằng http:// hoặc https://</span>}
              </div>
            ))}
          </List>
        )}
        {soc.length < 8 && <Btn full icon={Plus} onClick={() => setSoc([...soc, { kind: "facebook", url: "" }])}>Thêm liên kết</Btn>}
      </Group>
      <Group title="Bản tiếng Anh (không bắt buộc)" className="mt-5">
        <Field label="Giới thiệu bằng tiếng Anh"><textarea className={IN} rows={3} maxLength={400} value={f.ben} placeholder="A short intro" onChange={set("ben")} /></Field>
        <Field label="Nhãn ngắn bằng tiếng Anh"><input className={IN} value={f.cen} placeholder="Coffee, Cakes" onChange={set("cen")} /></Field>
      </Group>
      <MainAction text="Lưu thông tin" enabled={!bad} loading={save.isPending} visible={dirty} onClick={submit} />
    </>
  );
}

// ───────── Telegram ─────────
function TgForm({ d }: { d: Data }) {
  const t = d.tg;
  const act = useAdmAction<Msg>("settings", { refresh: ["settings"], ok: (r) => r.data.message ?? "Đã lưu" });
  const [reply, setReply] = useState(t.reply);
  const [stranger, setStranger] = useState(t.strangerReply);
  const dirty = reply !== t.reply || stranger !== t.strangerReply;
  const busy = act.isPending;
  const intent = (act.variables?.form as { intent?: string } | undefined)?.intent;
  const status = t.linked ? `Đã kết nối ${t.chatName ?? ""}`.trim() : t.hasToken ? "Chưa kết nối" : "Chưa có bot";
  const setup = async () => { if (!t.bot || (await confirmTg("Cài lại bot? Tin nhắn đang chờ sẽ bị bỏ qua."))) act.mutate({ form: { intent: "tg-setup" } }); };
  const open = (u: string) => { const w = tgApp(); if (w?.openLink) w.openLink(u); else window.open(u, "_blank"); };
  const setEv = (k: "contact" | "email" | "login", v: boolean) => act.mutate({ form: { intent: "tg-events", "ev.contact": t.events.contact, "ev.email": t.events.email, "ev.login": t.events.login, [`ev.${k}`]: v } });
  return (
    <>
      <Card className="mb-5 grid gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={t.linked ? "ok" : undefined}>{status}</Badge>
          {t.bot && <Badge>@{t.bot}</Badge>}
        </div>
        <p className="text-[13px] text-muted">{t.hasToken ? "Tin mới sẽ báo thẳng về Telegram." : "Chưa có bot. Nhờ người quản lý máy chủ gắn bot trước."}</p>
        <div className="grid gap-2">
          <Btn full icon={Bot} disabled={!t.hasToken || busy} loading={busy && intent === "tg-setup"} onClick={() => void setup()}>{t.bot ? "Cài lại bot" : "Cài bot"}</Btn>
          {t.link && <Btn full kind="primary" icon={ExternalLink} onClick={() => open(t.link!)}>Mở Telegram để kết nối</Btn>}
          {t.linked && <Btn full icon={Send} disabled={busy} loading={busy && intent === "tg-test"} onClick={() => act.mutate({ form: { intent: "tg-test" } })}>Gửi tin thử</Btn>}
        </div>
      </Card>
      {t.linked && (
        <Group title="Báo cho tôi khi có">
          <List>
            <Switch label="Lời nhắn từ khách" on={t.events.contact} disabled={busy} onChange={(v) => setEv("contact", v)} />
            <Switch label="Thư mới" on={t.events.email} disabled={busy} onChange={(v) => setEv("email", v)} />
            <Switch label="Đăng nhập quản trị" on={t.events.login} disabled={busy} onChange={(v) => setEv("login", v)} />
          </List>
        </Group>
      )}
      <Group title="Tự trả lời người lạ">
        <List className="mb-3"><Switch label="Bật tự trả lời" sub="Mỗi người nhận tối đa 1 tin trong 6 giờ." on={stranger} onChange={setStranger} /></List>
        <Field label="Nội dung trả lời" hint="Để trống thì dùng câu có sẵn."><textarea className={IN} rows={5} maxLength={1000} value={reply} placeholder={t.defaultReply} onChange={(e) => setReply(e.target.value)} /></Field>
      </Group>
      <MainAction text="Lưu tin trả lời" visible={dirty} loading={busy} onClick={() => act.mutate({ form: { intent: "tg-reply", reply, strangerReply: stranger } })} />
    </>
  );
}

// ───────── Hiển thị trên Google ─────────
function SeoForm({ d }: { d: Data }) {
  const [v, setV] = useState<Record<string, string>>(d.seo.verify);
  const save = useAdmAction<Msg>("settings", { refresh: ["settings"], ok: "Đã lưu mã xác minh" });
  const ping = useAdmAction<Msg>("settings", { refresh: ["settings"], ok: "Đã báo cho các công cụ tìm kiếm" });
  const dirty = VERIFY.some(([k]) => (v[k] ?? "") !== (d.seo.verify[k] ?? ""));
  const lp = d.seo.lastPing;
  const doSave = () => {
    const form: Record<string, string> = { intent: "seo" };
    for (const [k] of VERIFY) form["v." + k] = v[k] ?? "";
    save.mutate({ form });
  };
  const doPing = async () => { if (await confirmTg("Báo cho Bing, Yandex và các nơi khác biết website có nội dung mới?")) ping.mutate({ form: { intent: "seo-ping" } }); };
  return (
    <>
      <Note>Bài mới đã tự được báo cho Google và các công cụ tìm kiếm.</Note>
      <Group title="Báo cập nhật">
        <Card className="grid gap-2">
          <Btn full icon={Share2} loading={ping.isPending} onClick={() => void doPing()}>Báo công cụ tìm kiếm ngay</Btn>
          <span className="px-1 text-[13px] text-muted">{lp ? "Lần gần nhất: " + fmtDateTime(lp.at) : "Chưa báo lần nào"}</span>
        </Card>
      </Group>
      <Group title="Xác minh chủ sở hữu (không bắt buộc)">
        <p className="mb-2 px-1 text-[13px] text-muted">Dán mã do Google hoặc nơi khác cấp cho bạn.</p>
        {VERIFY.map(([k, l]) => (
          <Field key={k} label={l}>
            <input className={IN + " text-[14px]"} value={v[k] ?? ""} autoCapitalize="off" autoCorrect="off" spellCheck={false} placeholder="Dán mã vào đây" onChange={(e) => setV({ ...v, [k]: e.target.value })} />
          </Field>
        ))}
      </Group>
      <MainAction text="Lưu mã" visible={dirty} loading={save.isPending} onClick={doSave} />
    </>
  );
}

// ───────── Chuyên mục ─────────
function CatsForm({ d }: { d: Data }) {
  const [vi, setVi] = useState("");
  const [en, setEn] = useState("");
  const add = useAdmAction<Msg>("settings", { refresh: ["settings"], ok: "Đã thêm chuyên mục" });
  const submit = () => { if (vi.trim() && !add.isPending) add.mutate({ form: { intent: "category", vi: vi.trim(), en: en.trim() } }, { onSuccess: () => { setVi(""); setEn(""); } }); };
  return (
    <>
      <Group title={"Chuyên mục hiện có (" + d.cats.length + ")"}>
        {d.cats.length ? (
          <List>{d.cats.map((c) => (
            <div key={c.id} className="flex min-h-[52px] flex-col justify-center px-3.5 py-2">
              <span className="truncate text-[15px] font-medium">{c.name.vi}</span>
              {c.name.en && c.name.en !== c.name.vi && <span className="truncate text-[13px] text-muted">{c.name.en}</span>}
            </div>
          ))}</List>
        ) : <p className="px-1 text-[14px] text-muted">Chưa có chuyên mục.</p>}
        <p className="mt-1.5 px-1 text-[12px] text-muted">Chưa sửa hoặc xoá được chuyên mục.</p>
      </Group>
      <Group title="Thêm chuyên mục">
        <Field label="Tên (tiếng Việt)"><input className={IN} value={vi} placeholder="Ví dụ: Mẹo kinh doanh" onChange={(e) => setVi(e.target.value)} /></Field>
        <Field label="Tên tiếng Anh (không bắt buộc)"><input className={IN} value={en} placeholder="Ví dụ: Business tips" onChange={(e) => setEn(e.target.value)} /></Field>
      </Group>
      <MainAction text="Thêm chuyên mục" icon={Plus} visible={!!vi.trim()} loading={add.isPending} onClick={submit} />
    </>
  );
}
