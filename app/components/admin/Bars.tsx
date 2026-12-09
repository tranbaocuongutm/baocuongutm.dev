// Biểu đồ cột gọn kiểu Apple cho trang quản trị
export function Bars({ data, height = 200, color = "var(--accent)", format = (n: number) => String(n) }: {
  data: { label: string; value: number }[]; height?: number; color?: string; format?: (n: number) => string;
}) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="flex items-end gap-1.5 sm:gap-3" style={{ height }} role="img" aria-label={data.map((d) => `${d.label}: ${format(d.value)}`).join(", ")}>
      {data.map((d) => (
        <div key={d.label} className="flex-1 h-full flex flex-col justify-end items-center gap-1.5 min-w-0">
          <span className="text-xs font-semibold">{format(d.value)}</span>
          <div className="w-full max-w-12 rounded-md transition-all" style={{ height: `${Math.max(2, (d.value / max) * (height - 44))}px`, background: color, opacity: d.value ? 1 : 0.25 }} />
          <span className="text-[11px] text-muted truncate w-full text-center">{d.label}</span>
        </div>
      ))}
    </div>
  );
}
