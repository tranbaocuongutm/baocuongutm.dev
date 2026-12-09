// Ô chọn chuẩn của CMS (BẮT BUỘC dùng thay <select>):
//  • Máy tính: danh sách thả xuống ngay dưới ô (tự lật lên nếu thiếu chỗ), điều khiển bằng phím.
//  • Điện thoại / màn hình nhỏ: bottom sheet.
//  • Nhiều hơn SEARCH_THRESHOLD (5) lựa chọn: luôn có ô tìm kiếm (bỏ dấu tiếng Việt).
//  • Dùng được trong <Form> như select thường: có `name`, `defaultValue`, `required`, tự về mặc định khi form reset.
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Sheet } from "./Sheet";
import { fold, useCompact } from "./hooks";

export const SEARCH_THRESHOLD = 5;

export type SelectOption = { value: string; label: string; hint?: string; group?: string; disabled?: boolean; icon?: ReactNode };
export type SelectProps = {
  options: (SelectOption | string)[];
  name?: string;
  value?: string;                 // điều khiển từ ngoài
  defaultValue?: string;          // không điều khiển
  onChange?: (value: string) => void;
  placeholder?: string;
  label?: string;                 // tiêu đề sheet + aria-label
  required?: boolean;
  disabled?: boolean;
  searchable?: boolean;           // ép bật/tắt tìm kiếm (mặc định: tự bật khi > 5 lựa chọn)
  className?: string;             // cho ô bấm
  wrapClassName?: string;         // cho khung ngoài (độ rộng), mặc định w-full
  id?: string;
};

const norm = (o: SelectOption | string): SelectOption => (typeof o === "string" ? { value: o, label: o } : o);

export function Select({ options: raw, name, value, defaultValue = "", onChange, placeholder = "— Chọn —", label, required, disabled, searchable, className = "", wrapClassName = "w-full", id }: SelectProps) {
  const options = useMemo(() => raw.map(norm), [raw]);
  const [inner, setInner] = useState(defaultValue);
  const current = value ?? inner;
  const selected = options.find((o) => o.value === current);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const [up, setUp] = useState(false);
  const compact = useCompact();
  const autoId = useId();
  const listId = `${id ?? autoId}-list`;
  const wrap = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const hidden = useRef<HTMLInputElement>(null);
  const withSearch = searchable ?? options.length > SEARCH_THRESHOLD;

  const shown = useMemo(() => {
    const k = fold(q.trim());
    return k ? options.filter((o) => fold(`${o.label} ${o.hint ?? ""} ${o.value}`).includes(k)) : options;
  }, [options, q]);

  // form.reset() → về giá trị mặc định
  useEffect(() => {
    const form = hidden.current?.form;
    if (!form || value !== undefined) return;
    const r = () => setInner(defaultValue);
    form.addEventListener("reset", r);
    return () => form.removeEventListener("reset", r);
  }, [defaultValue, value]);

  const openList = () => {
    if (disabled) return;
    setQ("");
    setActive(Math.max(0, options.findIndex((o) => o.value === current)));
    if (!compact && wrap.current) {
      const r = wrap.current.getBoundingClientRect();
      setUp(innerHeight - r.bottom < 320 && r.top > innerHeight - r.bottom);
    }
    setOpen(true);
  };
  const close = (refocus = true) => { setOpen(false); if (refocus) trigger.current?.focus({ preventScroll: true }); };
  const pick = (o: SelectOption) => {
    if (o.disabled) return;
    if (value === undefined) setInner(o.value);
    onChange?.(o.value);
    // báo cho form/listener biết giá trị đổi (giống select gốc)
    queueMicrotask(() => hidden.current?.dispatchEvent(new Event("change", { bubbles: true })));
    close();
  };

  // máy tính: đóng khi bấm ra ngoài
  useEffect(() => {
    if (!open || compact) return;
    const out = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) close(false); };
    addEventListener("pointerdown", out);
    return () => removeEventListener("pointerdown", out);
  }, [open, compact]); // eslint-disable-line react-hooks/exhaustive-deps

  useLayoutEffect(() => {
    if (!open) return;
    if (!compact) (withSearch ? search.current : list.current)?.focus({ preventScroll: true });
    list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" }); }, [active]);
  useEffect(() => setActive(0), [q]);

  const onKeys = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(shown.length - 1, a + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === "Home") { e.preventDefault(); setActive(0); }
    else if (e.key === "End") { e.preventDefault(); setActive(shown.length - 1); }
    else if (e.key === "Enter") { e.preventDefault(); if (shown[active]) pick(shown[active]); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === "Tab") close(false);
    else if (!withSearch && e.key.length === 1) {
      // gõ chữ cái đầu để nhảy (khi không có ô tìm kiếm)
      const i = shown.findIndex((o, j) => j > active && fold(o.label).startsWith(fold(e.key)));
      const k = i >= 0 ? i : shown.findIndex((o) => fold(o.label).startsWith(fold(e.key)));
      if (k >= 0) setActive(k);
    }
  };

  const items = (
    <ul ref={list} id={listId} role="listbox" aria-label={label} tabIndex={-1} onKeyDown={onKeys}
      className={compact ? "px-2 pb-2" : "max-h-72 overflow-y-auto p-1 outline-none"}>
      {shown.map((o, i) => {
        const showGroup = o.group && o.group !== shown[i - 1]?.group;
        return (
          <li key={o.value || `__${i}`} role="presentation">
            {showGroup && <div className="px-3 pt-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted">{o.group}</div>}
            <div role="option" aria-selected={o.value === current} aria-disabled={o.disabled} data-i={i}
              onPointerEnter={() => !compact && setActive(i)} onClick={() => pick(o)}
              className={`flex cursor-pointer items-center gap-3 rounded-xl px-3 ${compact ? "min-h-12 text-base" : "min-h-9 text-sm"}
                ${o.disabled ? "opacity-40" : ""} ${i === active && !compact ? "bg-fill" : ""} ${compact ? "active:bg-fill" : ""}`}>
              {o.icon}
              <span className="min-w-0 flex-1">
                <span className={`block truncate ${o.value === current ? "font-semibold" : ""}`}>{o.label}</span>
                {o.hint && <span className="block truncate text-xs text-muted">{o.hint}</span>}
              </span>
              {o.value === current && <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-accent"><path d="M5 12l5 5 9-10" /></svg>}
            </div>
          </li>
        );
      })}
      {!shown.length && <li className="px-3 py-6 text-center text-sm text-muted">Không có kết quả cho “{q}”</li>}
    </ul>
  );

  const searchBox = withSearch && (
    <div className={compact ? "px-3 pb-2" : "border-b border-line p-1.5"}>
      <input ref={search} type="search" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKeys}
        placeholder="Tìm…" aria-label="Tìm trong danh sách" aria-controls={listId} enterKeyHint="search" autoComplete="off"
        className="input !rounded-lg !py-1.5" />
    </div>
  );

  return (
    <div ref={wrap} className={`relative min-w-0 ${wrapClassName}`}>
      <input ref={hidden} type="text" name={name} value={current} required={required} onChange={() => {}} tabIndex={-1} aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 h-px opacity-0"
        onInvalid={() => trigger.current?.focus()} />
      <button ref={trigger} type="button" id={id} disabled={disabled} aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? listId : undefined}
        aria-label={label ? `${label}: ${selected?.label ?? placeholder}` : undefined}
        onClick={() => (open ? close() : openList())}
        onKeyDown={(e) => { if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) { e.preventDefault(); openList(); } }}
        className={`input flex items-center gap-2 text-left disabled:opacity-50 ${className}`}>
        <span className={`min-w-0 flex-1 truncate ${selected ? "" : "text-muted"}`}>{selected?.label ?? placeholder}</span>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 text-muted transition ${open && !compact ? "rotate-180" : ""}`}><path d="M6 9l6 6 6-6" /></svg>
      </button>

      {open && !compact && (
        <div className={`absolute left-0 z-50 w-full min-w-48 overflow-hidden rounded-xl border border-line bg-paper shadow-xl shadow-black/10 animate-[fade_.12s_ease-out] ${up ? "bottom-full mb-1.5" : "top-full mt-1.5"}`}>
          {searchBox}
          {items}
        </div>
      )}
      {compact && (
        <Sheet open={open} onClose={() => close()} title={label ?? placeholder} tall={withSearch && options.length > 8}>
          {searchBox}
          {items}
        </Sheet>
      )}
    </div>
  );
}
