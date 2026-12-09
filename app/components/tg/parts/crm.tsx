// Phần dùng chung của màn Khách hàng (danh sách + chi tiết): nhãn, kiểu dữ liệu, bảng chọn, bảng nhập.
import { useState, type ReactNode } from "react";
import { Check } from "lucide-react";
import { Btn, Sheet } from "~/components/tg/ui";
import { haptic, useMainButton } from "~/components/tg/core";

export const STAGES: Record<string, string> = { lead: "Tiềm năng", contacted: "Đã liên hệ", qualified: "Quan tâm thật", customer: "Khách hàng", churned: "Đã rời" };
export const DEAL_STAGES: Record<string, string> = { new: "Mới", proposal: "Báo giá", negotiation: "Thương lượng", won: "Đã chốt", lost: "Không chốt" };
export const KINDS: Record<string, string> = { note: "Ghi chú", call: "Gọi điện", email: "Email", meeting: "Gặp mặt", task: "Việc cần làm" };
export const SOURCE_LABEL: Record<string, string> = {
  manual: "Tự nhập", website: "Trang web", email: "Email", zalo: "Zalo", facebook: "Facebook", tiktok: "TikTok", referral: "Người quen giới thiệu", "walk-in": "Khách đến tiệm",
};
export const opts = (m: Record<string, string>) => Object.entries(m).map(([value, label]) => ({ value, label }));
export const vnd = (n: number) => Math.round(n).toLocaleString("vi-VN") + " ₫";

export type CrmRow = { id: string; name: string; email: string | null; phone: string | null; company: string | null; stage: string; source: string; updated_at: number; owner: string | null; open_value: number };
export type DealRow = { id: string; title: string; value: number; stage: string; contact_id: string; contact: string; expected_close: number | null };
export type CrmList = { contacts: CrmRow[]; deals: DealRow[]; canWrite: boolean };
export type Contact = { id: string; name: string; email: string | null; phone: string | null; company: string | null; source: string; stage: string; tags: string[]; owner_id: string | null; notes: string | null; ai_summary: string | null; created_at: number; updated_at: number };
export type Deal = { id: string; title: string; value: number; stage: string; expected_close: number | null };
export type Act = { id: string; kind: string; content: string; due_at: number | null; done: number; created_at: number; user: string | null };
export type MailMsg = { id: string; direction: string; subject: string; text_body: string; status: string; created_at: number; message_id: string | null };
export type Detail = { c: Contact; deals: Deal[]; acts: Act[]; users: { id: string; name: string }[]; mails: MailMsg[]; emailOn: boolean; canWrite: boolean; canAi: boolean };

export const initial = (name: string) => (name.trim()[0] ?? "?").toUpperCase();

export function Avatar({ name, size = 44 }: { name: string; size?: number }) {
  return <span className="grid shrink-0 place-items-center rounded-full bg-accent/15 font-bold text-accent" style={{ width: size, height: size, fontSize: size * 0.42 }} aria-hidden>{initial(name)}</span>;
}

/** Bảng chọn một mục (có dấu tích mục đang chọn) */
export function PickSheet({ title, options, value, onPick, onClose }: { title: string; options: { value: string; label: string }[]; value: string; onPick: (v: string) => void; onClose: () => void }) {
  return (
    <Sheet open onClose={onClose} title={title}>
      <div className="divide-y divide-line pb-2">
        {options.map((o) => (
          <button key={o.value} type="button" onClick={() => { haptic("tap"); onPick(o.value); }} className="flex min-h-12 w-full items-center gap-3 px-4 py-2 text-left active:bg-fill">
            <span className="min-w-0 flex-1 truncate text-[15px] font-medium">{o.label}</span>
            {o.value === value && <Check size={18} className="text-accent" />}
          </button>
        ))}
      </div>
    </Sheet>
  );
}

/** Bảng nhập: nút chính dùng nút Telegram dưới đáy, không có thì hiện nút trong bảng */
export function FormSheet({ title, text, enabled, loading, onSubmit, onClose, children }: { title: string; text: string; enabled: boolean; loading?: boolean; onSubmit: () => void; onClose: () => void; children: ReactNode }) {
  const native = useMainButton({ text, onClick: onSubmit, enabled, loading: !!loading });
  return (
    <Sheet open onClose={onClose} title={title} footer={native ? undefined : <Btn kind="primary" full onClick={onSubmit} disabled={!enabled} loading={loading}>{text}</Btn>}>
      <div className="px-4 pb-3 pt-3">{children}</div>
    </Sheet>
  );
}

/** Nút chọn mở bảng chọn (dùng trong form) */
export function PickField({ label, value, options, onChange }: { label: string; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mb-3 grid gap-1.5">
      <span className="px-1 text-[13px] font-semibold text-muted">{label}</span>
      <button type="button" onClick={() => setOpen(true)} className="input flex min-h-11 w-full items-center text-left">{options.find((o) => o.value === value)?.label ?? value}</button>
      {open && <PickSheet title={label} options={options} value={value} onClose={() => setOpen(false)} onPick={(v) => { onChange(v); setOpen(false); }} />}
    </div>
  );
}
