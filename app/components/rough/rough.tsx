// rough.js CHỈ dùng để vẽ minh hoạ (khối "Minh hoạ vẽ tay"). Giao diện dùng Tailwind.
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { Options } from "roughjs/bin/core";
import type { RoughSVG } from "roughjs/bin/svg";

// tải roughjs khi lần đầu cần vẽ (không nằm trong gói JS ban đầu)
let roughP: Promise<typeof import("roughjs").default> | null = null;
const loadRough = () => (roughP ??= import("roughjs").then((m) => m.default));

type RoughCfg = { roughness: number; bowing: number; strokeWidth: number; fillStyle: string };
const RoughCtx = createContext<RoughCfg>({ roughness: 1.6, bowing: 1.2, strokeWidth: 2, fillStyle: "hachure" });
export const RoughProvider = ({ value, children }: { value: RoughCfg; children: ReactNode }) =>
  <RoughCtx.Provider value={value}>{children}</RoughCtx.Provider>;
export const useRoughCfg = () => useContext(RoughCtx);


/** Thuộc tính SVG không hiểu var(--x): đổi sang màu thật lúc vẽ */
function resolveVars<T>(o: T): T {
  const cs = getComputedStyle(document.documentElement);
  const fix = (v: unknown) => typeof v === "string" && v.startsWith("var(")
    ? cs.getPropertyValue(v.slice(4, -1).split(",")[0].trim()).trim() || v : v;
  return Object.fromEntries(Object.entries(o as object).map(([k, v]) => [k, fix(v)])) as T;
}

async function drawInto(svg: SVGSVGElement, paint: (rc: RoughSVG) => SVGGElement[]) {
  const rough = await loadRough();
  while (svg.firstChild) svg.removeChild(svg.firstChild);
  const base = rough.svg(svg);
  // bọc mọi hàm vẽ để tự giải biến CSS trong options (luôn là đối số cuối)
  const rc = new Proxy(base, {
    get(t, k) {
      const f = (t as never)[k] as unknown;
      if (typeof f !== "function") return f;
      return (...args: unknown[]) => {
        const last = args[args.length - 1];
        if (last && typeof last === "object" && !Array.isArray(last)) args[args.length - 1] = resolveVars(last);
        return (f as (...a: unknown[]) => unknown).apply(t, args);
      };
    },
  });
  paint(rc).forEach((n) => svg.appendChild(n));
}

/** Tăng mỗi khi đổi sáng/tối để vẽ lại với màu mới */
function useThemeTick() {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const bump = () => setTick((n) => n + 1);
    const mo = new MutationObserver(bump);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-mode", "style"] });
    const mq = matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", bump);
    return () => { mo.disconnect(); mq.removeEventListener("change", bump); };
  }, []);
  return tick;
}

type RC = RoughSVG;
type Paint = (rc: RC, o: (seed: number, extra?: Options) => Options, cfg: RoughCfg) => SVGGElement[];

/** Các mẫu minh hoạ. viewBox chung 360×200 */
const PRESETS: Record<string, { name: string; paint: Paint }> = {
  workspace: {
    name: "Bàn làm việc (laptop, cà phê, tay cầm)",
    paint: (rc, o, cfg) => [
      rc.rectangle(40, 50, 130, 82, o(11, { fill: "var(--paper)", fillStyle: "solid" })),
      rc.rectangle(51, 61, 108, 60, o(12, { fill: "var(--accent2)", fillStyle: cfg.fillStyle as Options["fillStyle"], hachureGap: 6 })),
      rc.polygon([[24, 132], [186, 132], [198, 148], [12, 148]], o(13, { fill: "var(--paper)", fillStyle: "solid" })),
      rc.polygon([[214, 92], [256, 92], [251, 146], [219, 146]], o(21, { fill: "var(--accent)", hachureGap: 5 })),
      rc.arc(258, 114, 18, 24, -Math.PI / 2, Math.PI / 2, false, o(22)),
      rc.curve([[225, 82], [230, 68], [225, 56]], o(23)), rc.curve([[240, 82], [245, 66], [240, 52]], o(24)),
      rc.path("M282 116 q8 -18 28 -12 h8 q20 -6 28 12 q8 26 -8 28 q-8 0 -14 -10 h-20 q-6 10 -14 10 q-16 -2 -8 -28 Z", o(31, { fill: "var(--paper)", fillStyle: "solid" })),
      rc.circle(336, 120, 7, o(32, { fill: "var(--accent)", fillStyle: "solid" })),
      rc.line(296, 122, 308, 122, o(33)), rc.line(302, 116, 302, 128, o(34)),
    ],
  },
  growth: {
    name: "Biểu đồ tăng trưởng",
    paint: (rc, o) => [
      rc.line(40, 170, 330, 170, o(1)), rc.line(40, 170, 40, 24, o(2)),
      ...[40, 70, 100, 130].map((h, i) => rc.rectangle(70 + i * 62, 170 - h, 36, h, o(10 + i, { fill: i === 3 ? "var(--accent)" : "var(--accent2)", hachureGap: 6 }))),
      rc.curve([[70, 120], [140, 104], [200, 72], [270, 30]], o(20, { stroke: "var(--accent)", strokeWidth: 2.4 })),
      rc.polygon([[270, 30], [252, 30], [264, 44]], o(21, { fill: "var(--accent)", fillStyle: "solid", stroke: "var(--accent)" })),
    ],
  },
  chat: {
    name: "Trò chuyện / hỗ trợ",
    paint: (rc, o) => [
      rc.rectangle(30, 30, 170, 70, o(1, { fill: "var(--paper)", fillStyle: "solid" })),
      rc.polygon([[60, 100], [80, 100], [56, 124]], o(2, { fill: "var(--paper)", fillStyle: "solid" })),
      ...[0, 1, 2].map((i) => rc.line(50, 50 + i * 16, 180 - i * 34, 50 + i * 16, o(3 + i))),
      rc.rectangle(160, 100, 170, 70, o(10, { fill: "var(--accent)", hachureGap: 6 })),
      rc.polygon([[300, 170], [280, 170], [304, 192]], o(11, { fill: "var(--accent)", fillStyle: "solid" })),
      ...[0, 1, 2].map((i) => rc.circle(215 + i * 30, 135, 12, o(12 + i, { fill: "var(--paper)", fillStyle: "solid" }))),
    ],
  },
  rocket: {
    name: "Tên lửa khởi động",
    paint: (rc, o) => [
      rc.path("M180 20 C 215 50 220 100 205 140 L 155 140 C 140 100 145 50 180 20 Z", o(1, { fill: "var(--paper)", fillStyle: "solid" })),
      rc.circle(180, 75, 26, o(2, { fill: "var(--accent2)", fillStyle: "solid" })),
      rc.polygon([[155, 112], [128, 150], [155, 140]], o(3, { fill: "var(--accent)", hachureGap: 5 })),
      rc.polygon([[205, 112], [232, 150], [205, 140]], o(4, { fill: "var(--accent)", hachureGap: 5 })),
      rc.polygon([[162, 142], [198, 142], [180, 190]], o(5, { fill: "var(--accent)", fillStyle: "zigzag", hachureGap: 4 })),
      ...[[60, 50], [300, 40], [280, 150], [70, 150]].map(([x, y], i) => rc.path(`M${x} ${y - 10} L${x + 3} ${y - 3} L${x + 10} ${y} L${x + 3} ${y + 3} L${x} ${y + 10} L${x - 3} ${y + 3} L${x - 10} ${y} L${x - 3} ${y - 3} Z`, o(20 + i, { fill: "var(--accent)", fillStyle: "solid" }))),
    ],
  },
  arrow: {
    name: "Mũi tên chỉ xuống",
    paint: (rc, o) => [
      rc.curve([[60, 30], [160, 20], [230, 80], [200, 160]], o(1, { stroke: "var(--accent)", strokeWidth: 2.6 })),
      rc.linearPath([[178, 140], [200, 165], [222, 138]], o(2, { stroke: "var(--accent)", strokeWidth: 2.6 })),
    ],
  },
  divider: {
    name: "Đường lượn ngăn cách",
    paint: (rc, o) => [rc.curve(Array.from({ length: 9 }, (_, i) => [20 + i * 40, 100 + (i % 2 ? -14 : 14)] as [number, number]), o(1, { stroke: "var(--accent)", strokeWidth: 2.2 }))],
  },
};
export const ILLUSTRATIONS = Object.entries(PRESETS).map(([value, p]) => ({ value, label: p.name }));

/** Hình minh hoạ vẽ tay. Nét theo thông số rough của theme đang bật. */
export function Illustration({ preset = "workspace", className, label }: { preset?: string; className?: string; label?: string }) {
  const cfg = useRoughCfg();
  const tick = useThemeTick();
  const svgRef = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (!svgRef.current) return;
    const p = PRESETS[preset] ?? PRESETS.workspace;
    const o = (seed: number, extra: Options = {}) => ({ ...cfg, seed, stroke: "var(--ink)", ...extra }) as Options;
    void drawInto(svgRef.current, (rc) => p.paint(rc, o, cfg));
  }, [cfg, tick, preset]);
  return <svg ref={svgRef} viewBox="0 0 360 200" className={className} style={{ overflow: "visible" }} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} />;
}

