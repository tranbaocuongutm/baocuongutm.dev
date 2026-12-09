// Bộ thành phần vẽ tay bằng rough.js — đọc thông số từ theme đang bật.
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type CSSProperties } from "react";
import rough from "roughjs";
import type { Options } from "roughjs/bin/core";

type RoughCfg = { roughness: number; bowing: number; strokeWidth: number; fillStyle: string };
const RoughCtx = createContext<RoughCfg>({ roughness: 1.6, bowing: 1.2, strokeWidth: 2, fillStyle: "hachure" });
export const RoughProvider = ({ value, children }: { value: RoughCfg; children: ReactNode }) =>
  <RoughCtx.Provider value={value}>{children}</RoughCtx.Provider>;
export const useRoughCfg = () => useContext(RoughCtx);

const useIso = typeof window === "undefined" ? useEffect : useLayoutEffect;

function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useIso(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const b = e.borderBoxSize?.[0];
      setSize({ w: Math.round(b ? b.inlineSize : el.offsetWidth), h: Math.round(b ? b.blockSize : el.offsetHeight) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

/** Hạt giống ổn định để nét vẽ không nhảy mỗi lần render */
const seedOf = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % 2 ** 31 || 1;

/** Thuộc tính SVG không hiểu var(--x): đổi sang màu thật lúc vẽ */
function resolveVars<T>(o: T): T {
  const cs = getComputedStyle(document.documentElement);
  const fix = (v: unknown) => typeof v === "string" && v.startsWith("var(")
    ? cs.getPropertyValue(v.slice(4, -1).split(",")[0].trim()).trim() || v : v;
  return Object.fromEntries(Object.entries(o as object).map(([k, v]) => [k, fix(v)])) as T;
}

function drawInto(svg: SVGSVGElement, paint: (rc: { [K in keyof ReturnType<typeof rough.svg>]: ReturnType<typeof rough.svg>[K] }) => SVGGElement[]) {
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

/** Khung vẽ tay bao quanh nội dung */
export function RoughBox({
  children, className, style, stroke = "var(--ink)", fill, seed = "box", padding = 4, as: Tag = "div", opts,
}: {
  children?: ReactNode; className?: string; style?: CSSProperties; stroke?: string; fill?: string;
  seed?: string; padding?: number; as?: "div" | "section" | "article" | "li"; opts?: Options;
}) {
  const cfg = useRoughCfg();
  const tick = useThemeTick();
  const [ref, { w, h }] = useSize<HTMLDivElement>();
  const svgRef = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (!svgRef.current || !w || !h) return;
    drawInto(svgRef.current, (rc) => [rc.rectangle(padding, padding, w - padding * 2, h - padding * 2, {
      ...cfg, seed: seedOf(seed), stroke, fill, fillWeight: 0.6, hachureGap: 7, ...opts,
    } as Options)]);
  }, [w, h, cfg, stroke, fill, seed, padding, opts, tick]);
  return (
    <Tag ref={ref as never} className={className} style={{ position: "relative", ...style }}>
      <svg ref={svgRef} aria-hidden width={w} height={h} style={{ position: "absolute", inset: 0, pointerEvents: "none", overflow: "visible", zIndex: 0 }} />
      <div style={{ position: "relative", zIndex: 1 }}>{children}</div>
    </Tag>
  );
}

/** Gạch chân/khoanh tròn kiểu bút dạ cho chữ */
export function RoughMark({ children, kind = "underline", color = "var(--accent)", seed = "mark" }: {
  children: ReactNode; kind?: "underline" | "circle" | "highlight"; color?: string; seed?: string;
}) {
  const cfg = useRoughCfg();
  const tick = useThemeTick();
  const [ref, { w, h }] = useSize<HTMLSpanElement>();
  const svgRef = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (!svgRef.current || !w) return;
    const o = { ...cfg, seed: seedOf(seed), stroke: color, strokeWidth: cfg.strokeWidth + 0.5 } as Options;
    drawInto(svgRef.current, (rc) => [
      kind === "underline" ? rc.curve([[0, h - 2], [w * 0.3, h + 1], [w * 0.7, h - 3], [w, h]], o)
        : kind === "circle" ? rc.ellipse(w / 2, h / 2, w + 18, h + 10, o)
          : rc.rectangle(-3, h * 0.45, w + 6, h * 0.5, { ...o, fill: color, fillStyle: "solid", stroke: "none" }),
    ]);
  }, [w, h, cfg, kind, color, seed, tick]);
  return (
    <span ref={ref} style={{ position: "relative", display: "inline-block" }}>
      <svg ref={svgRef} aria-hidden width={w} height={h} style={{ position: "absolute", inset: 0, overflow: "visible", pointerEvents: "none", zIndex: kind === "highlight" ? -1 : 0, opacity: kind === "highlight" ? 0.35 : 1 }} />
      {children}
    </span>
  );
}

/** Biểu đồ cột vẽ tay (dashboard / CRM) */
export function RoughBars({ data, height = 220, color = "var(--accent)", format = (n: number) => String(n) }: {
  data: { label: string; value: number }[]; height?: number; color?: string; format?: (n: number) => string;
}) {
  const cfg = useRoughCfg();
  const tick = useThemeTick();
  const [ref, { w }] = useSize<HTMLDivElement>();
  const svgRef = useRef<SVGSVGElement>(null);
  const max = Math.max(1, ...data.map((d) => d.value));
  const top = 22, bottom = 26;
  useEffect(() => {
    if (!svgRef.current || !w) return;
    const bw = w / Math.max(1, data.length);
    drawInto(svgRef.current, (rc) => [
      rc.line(0, height - bottom, w, height - bottom, { ...cfg, seed: 3, stroke: "var(--muted)" } as Options),
      ...data.map((d, i) => {
        const bh = ((height - top - bottom) * d.value) / max;
        return rc.rectangle(i * bw + bw * 0.2, height - bottom - bh, bw * 0.6, Math.max(bh, 1), {
          ...cfg, seed: seedOf(d.label), stroke: "var(--ink)", fill: color, hachureGap: 6, fillWeight: 1.4,
        } as Options);
      }),
    ]);
  }, [w, data, cfg, color, height, max, tick]);
  const bw = w / Math.max(1, data.length);
  return (
    <div ref={ref} style={{ position: "relative", height }} role="img" aria-label={data.map((d) => `${d.label}: ${format(d.value)}`).join(", ")}>
      <svg ref={svgRef} width={w} height={height} style={{ position: "absolute", inset: 0, overflow: "visible" }} />
      {w > 0 && data.map((d, i) => {
        const bh = ((height - top - bottom) * d.value) / max;
        return (
          <div key={d.label}>
            <span style={{ position: "absolute", left: i * bw, width: bw, top: height - bottom - bh - 20, textAlign: "center", fontSize: 12, fontWeight: 700 }}>{format(d.value)}</span>
            <span style={{ position: "absolute", left: i * bw, width: bw, bottom: 4, textAlign: "center", fontSize: 12, color: "var(--muted)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{d.label}</span>
          </div>
        );
      })}
    </div>
  );
}

/** Hình minh hoạ phác thảo: laptop + ly cà phê + tay cầm game — dùng ở trang chủ/login */
export function RoughDoodle({ width = 320, height = 150 }: { width?: number; height?: number }) {
  const cfg = useRoughCfg();
  const tick = useThemeTick();
  const svgRef = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (!svgRef.current) return;
    const o = (seed: number, extra: Options = {}) => ({ ...cfg, seed, stroke: "var(--ink)", ...extra }) as Options;
    drawInto(svgRef.current, (rc) => [
      // laptop
      rc.rectangle(20, 30, 120, 76, o(11, { fill: "var(--paper)", fillStyle: "solid" })),
      rc.rectangle(30, 40, 100, 56, o(12, { fill: "var(--accent2)", fillStyle: cfg.fillStyle as Options["fillStyle"], hachureGap: 6 })),
      rc.polygon([[6, 106], [154, 106], [166, 120], [-6, 120]], o(13, { fill: "var(--paper)", fillStyle: "solid" })),
      // ly cà phê
      rc.polygon([[190, 70], [230, 70], [225, 120], [195, 120]], o(21, { fill: "var(--accent)", hachureGap: 5 })),
      rc.arc(232, 90, 18, 22, -Math.PI / 2, Math.PI / 2, false, o(22)),
      rc.curve([[200, 60], [205, 48], [200, 38]], o(23)),
      rc.curve([[214, 60], [219, 46], [214, 34]], o(24)),
      // tay cầm game
      rc.path("M258 92 q8 -18 28 -12 h8 q20 -6 28 12 q8 26 -8 28 q-8 0 -14 -10 h-20 q-6 10 -14 10 q-16 -2 -8 -28 Z", o(31, { fill: "var(--paper)", fillStyle: "solid" })),
      rc.circle(312, 96, 7, o(32, { fill: "var(--accent)", fillStyle: "solid" })),
      rc.line(272, 98, 284, 98, o(33)), rc.line(278, 92, 278, 104, o(34)),
    ]);
  }, [cfg, tick]);
  return <svg ref={svgRef} viewBox={`-10 20 ${width + 20} ${height - 10}`} width="100%" style={{ maxWidth: width, height: "auto", overflow: "visible" }} aria-hidden />;
}
