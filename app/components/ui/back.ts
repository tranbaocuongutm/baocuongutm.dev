// Ngăn xếp "quay lại" dùng chung: bảng (Sheet) đang mở đăng ký vào đây để nút Back của
// Telegram / nút Back điện thoại đóng thứ trên cùng trước, rồi mới lùi trang.
import { useEffect, useRef, useSyncExternalStore } from "react";

type Layer = { id: number; close: () => void };
const layers: Layer[] = [];
const subs = new Set<() => void>();
let seq = 0;
const emit = () => subs.forEach((f) => f());

export const backLayers = {
  count: () => layers.length,
  /** Đóng lớp trên cùng; trả về false nếu không còn lớp nào */
  pop: () => { const top = layers[layers.length - 1]; if (!top) return false; top.close(); return true; },
  subscribe: (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; },
};

/** Khi open = true, Back sẽ gọi onClose trước mọi thao tác lùi trang */
export function useBackLayer(open: boolean, onClose: () => void) {
  const ref = useRef(onClose);
  useEffect(() => { ref.current = onClose; });
  useEffect(() => {
    if (!open) return;
    const id = ++seq;
    layers.push({ id, close: () => ref.current() });
    emit();
    return () => { const i = layers.findIndex((l) => l.id === id); if (i >= 0) layers.splice(i, 1); emit(); };
  }, [open]);
}

export const useBackLayerCount = () => useSyncExternalStore(backLayers.subscribe, backLayers.count, () => 0);
