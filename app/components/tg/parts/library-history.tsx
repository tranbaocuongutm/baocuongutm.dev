// Bảng lịch sử các bản của một khối trong kho.
import { RotateCcw } from "lucide-react";
import { fmtDateTime } from "~/lib/time";
import { Badge, Btn, Sheet } from "~/components/tg/ui";

export type Version = { version: number; created_at: number; user: string | null };

export function LibraryHistory({ open, onClose, versions, current, dirty, busy, onRestore }: {
  open: boolean; onClose: () => void; versions: Version[]; current: number; dirty: boolean; busy: boolean; onRestore: (v: number) => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title="Lịch sử các bản">
      {dirty && <p className="mb-2 text-[13px] text-muted">Hãy lưu thay đổi trước khi quay về bản cũ.</p>}
      <div className="divide-y divide-line">
        {versions.map((v) => (
          <div key={v.version} className="flex min-h-14 items-center gap-3 py-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-[15px] font-medium">Bản {v.version}{v.version === current && <Badge tone="ok">Đang dùng</Badge>}</div>
              <div className="truncate text-[13px] text-muted">{fmtDateTime(v.created_at)} · {v.user ?? "Không rõ"}</div>
            </div>
            {v.version !== current && <Btn icon={RotateCcw} disabled={busy || dirty} onClick={() => onRestore(v.version)}>Dùng bản này</Btn>}
          </div>
        ))}
        {!versions.length && <p className="py-6 text-center text-[14px] text-muted">Chưa có bản nào.</p>}
      </div>
    </Sheet>
  );
}
