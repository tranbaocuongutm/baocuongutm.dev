// /admin/tg/bot — Bot & AI ← sections/settings.tsx cũ (việc tự động, viết bài ngay, mô hình AI, tin trả lời người lạ)
// Lệnh app: settings, setAi, setReply, toggleAuto, seoNow. Chỉ chủ website được đổi.
import { useState } from "react";
import { Check, Image as ImageIcon, MessageSquare, Mic, Send, type LucideIcon } from "lucide-react";
import { fmtDateTime } from "~/lib/time";
import { confirmTg, useApiAction, useApiQuery, useTg, type AiKey, type AiModel, type Auto, type Settings } from "~/components/tg/core";
import { Badge, Field, Group, List, MainAction, Note, QueryView, Row, Screen, SearchBox, Sheet, SkForm, SkRows, Switch } from "~/components/tg/ui";

const ctxBadge = (n: number) => (n >= 1_000_000 ? "1M" : n > 0 ? Math.round(n / 1000) + "K" : "");
const AI_ROWS: [AiKey, string, LucideIcon][] = [["model", "Viết và trò chuyện", MessageSquare], ["visionModel", "Đọc ảnh", ImageIcon], ["asrModel", "Nghe ghi âm", Mic]];
const AUTO: [keyof Auto, string, string][] = [
  ["translate", "Dịch sang tiếng Anh", "AI dịch bài đã đăng sang tiếng Anh."],
  ["notes", "Lời bình của tác giả", "AI viết lời bình cho bài chưa có."],
  ["remind", "Nhắc việc", "Gửi tin nhắc đúng giờ."],
  ["digest", "Bản tin 8:00 sáng", "Việc hôm nay và bài sắp đăng."],
  ["seo", "Bài mới 6:00 sáng", "AI viết bài và gửi bạn duyệt."],
];
const CAMPAIGN = { owner: "Chủ quán", gamer: "Cộng đồng game" } as const;

export default function BotScreen() {
  const { boot, owner, say } = useTg();
  const q = useApiQuery<Settings>("settings");
  const toggle = useApiAction("toggleAuto", { refresh: ["api:boot"] });
  const now = useApiAction("seoNow");
  const pendingKey = toggle.isPending ? (toggle.variables as { key?: string } | undefined)?.key : undefined;
  const deny = () => say("Chỉ chủ website được đổi.", "info");

  const write = async (c: keyof typeof CAMPAIGN) => {
    if (!(await confirmTg("Viết bài mới cho nhóm “" + CAMPAIGN[c] + "” ngay bây giờ?"))) return;
    now.mutate({ campaign: c }, { onSuccess: () => say("Đang viết bài " + CAMPAIGN[c] + ". Vài phút nữa bot gửi bạn duyệt.", "ok") });
  };

  return (
    <Screen title="Bot & AI" back>
      {!owner && <Note>Bạn chỉ xem được, không sửa được.</Note>}
      <Group title="Việc tự động">
        <List>
          {AUTO.map(([k, t, d]) => (
            <Switch key={k} label={t} sub={d} on={pendingKey === k ? !boot.auto[k] : boot.auto[k]} disabled={toggle.isPending && pendingKey === k}
              onChange={() => (owner ? toggle.mutate({ key: k }) : deny())} />
          ))}
          <Row icon={Send} title="Đăng bài hẹn giờ" sub="Luôn bật" />
        </List>
        <p className="mt-1.5 px-1 text-[12px] text-muted">Kiểm tra mỗi 5 phút. Lần gần nhất: {boot.lastCron ? fmtDateTime(boot.lastCron) : "chưa có"}.</p>
      </Group>
      {owner && (
        <Group title="Viết bài mới ngay">
          <List>
            {(Object.keys(CAMPAIGN) as (keyof typeof CAMPAIGN)[]).map((c) => (
              <Row key={c} icon={Send} title={CAMPAIGN[c]} sub="AI tìm tư liệu và viết bài, rồi gửi bạn duyệt." onClick={() => !now.isPending && void write(c)} />
            ))}
          </List>
        </Group>
      )}
      <QueryView q={q} skeleton={<><SkRows n={3} /><div className="mt-5"><SkForm n={2} /></div></>}>
        {(d) => <Body d={d} />}
      </QueryView>
    </Screen>
  );
}

function Body({ d }: { d: Settings }) {
  const { owner, say } = useTg();
  const [pick, setPick] = useState<AiKey | null>(null);
  const [reply, setReply] = useState(d.reply);
  const [stranger, setStranger] = useState(d.strangerReply);
  const setAi = useApiAction("setAi", { refresh: ["api:settings"], ok: "Đã đổi AI" });
  const save = useApiAction("setReply", { refresh: ["api:settings"], ok: "Đã lưu tin trả lời" });
  const dirty = reply !== d.reply || stranger !== d.strangerReply;
  const cur = (k: AiKey) => (setAi.isPending && (setAi.variables as { key?: string } | undefined)?.key === k ? String((setAi.variables as { value?: string }).value) : d.ai[k]);
  const name = (k: AiKey) => d.models[k].find((m) => m.id === cur(k))?.label ?? cur(k).split("/").pop() ?? "—";
  const deny = () => say("Chỉ chủ website được đổi.", "info");
  const choose = (k: AiKey, id: string) => { setPick(null); if (id !== d.ai[k]) setAi.mutate({ key: k, value: id }); };
  const row = AI_ROWS.find((r) => r[0] === pick);
  return (
    <>
      <Group title="AI đang dùng">
        <List>
          {AI_ROWS.map(([k, label, I]) => <Row key={k} icon={I} title={label} sub={name(k)} chevron onClick={() => (owner ? setPick(k) : deny())} />)}
        </List>
      </Group>
      <Group title="Tin nhắn người lạ">
        <List className="mb-3"><Switch label="Trả lời người lạ" sub="Bot tự đáp khi có người lạ nhắn." on={stranger} onChange={(v) => (owner ? setStranger(v) : deny())} /></List>
        <Field label="Tin trả lời" hint="Để trống thì dùng tin có sẵn.">
          <textarea className="input w-full rounded-xl bg-paper" rows={4} maxLength={1000} value={reply} disabled={!owner || !stranger} placeholder={d.defaultReply} onChange={(e) => setReply(e.target.value)} />
        </Field>
      </Group>
      <MainAction text="Lưu tin trả lời" icon={Check} visible={owner && dirty && !pick} loading={save.isPending} onClick={() => save.mutate({ reply, strangerReply: stranger })} />
      <Sheet open={!!pick} onClose={() => setPick(null)} title={row?.[1]} tall={!!pick && d.models[pick].length > 5}>
        {pick && <ModelList models={d.models[pick]} value={cur(pick)} choose={(id) => choose(pick, id)} />}
      </Sheet>
    </>
  );
}

function ModelList({ models, value, choose }: { models: AiModel[]; value: string; choose: (id: string) => void }) {
  const [q, setQ] = useState("");
  const shown = models.filter((m) => (m.label + " " + m.note).toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div className="px-3.5 pb-3 pt-2">
      {models.length > 5 && <SearchBox value={q} onChange={setQ} placeholder="Tìm…" />}
      <div className="overflow-hidden rounded-[14px] bg-bg divide-y divide-line" role="radiogroup">
        {shown.map((m) => (
          <Row key={m.id} selected={m.id === value} title={m.label} onClick={() => choose(m.id)}
            sub={[m.note, m.vision && "Đọc ảnh", m.reasoning && "Suy luận"].filter(Boolean).join(" · ")}
            right={<>
              {ctxBadge(m.ctx) && <Badge>{ctxBadge(m.ctx)}</Badge>}
              {m.id === value && <Check size={17} className="text-accent" />}
            </>} />
        ))}
        {!shown.length && <p className="p-4 text-center text-[14px] text-muted">Không tìm thấy.</p>}
      </div>
    </div>
  );
}
