// Hình kỹ thuật và công thức luôn vừa bề ngang khung bài. Hình bị thu nhỏ nhiều thì có nút (hoặc chạm vào hình) mở bản lớn.
import { useEffect } from "react";
import type { Lang } from "~/lib/i18n";

/** Nhỏ hơn ngần này so với cỡ gốc thì chữ trong hình bắt đầu khó đọc */
const SMALL = 0.8;

export function FigureFit({ dep, lang }: { dep: string; lang: Lang }) {
  useEffect(() => {
    const vi = lang !== "en", undo: (() => void)[] = [];
    const open = (svg: SVGSVGElement, w: number) => {
      const d = document.createElement("dialog"), box = document.createElement("div"), x = document.createElement("button"), big = svg.cloneNode(true) as SVGSVGElement;
      d.className = "fig-dialog"; d.setAttribute("aria-label", svg.getAttribute("aria-label") ?? "");
      box.className = "fig-pan sci"; box.tabIndex = 0;
      big.style.cssText = `width:${Math.round(w)}px;height:auto`;
      x.type = "button"; x.className = "btn min-h-11"; x.textContent = vi ? "Đóng" : "Close"; x.onclick = () => d.close();
      box.appendChild(big); d.appendChild(box); d.appendChild(x);
      d.onclick = (e) => { if (e.target === d) d.close(); };
      d.onclose = () => d.remove();
      document.body.appendChild(d); d.showModal();
    };
    const fit: (() => void)[] = [];
    for (const svg of document.querySelectorAll<SVGSVGElement>("figure.sci .fig-scroll > svg")) {
      const w = svg.viewBox.baseVal.width, b = document.createElement("button");
      b.type = "button"; b.className = "fig-zoom"; b.textContent = vi ? "Xem hình lớn" : "View larger"; b.hidden = true;
      const go = () => { if (!b.hidden) open(svg, w); };
      b.addEventListener("click", go); svg.addEventListener("click", go);
      svg.parentElement!.insertAdjacentElement("afterend", b);
      fit.push(() => { b.hidden = svg.clientWidth >= w * SMALL; svg.style.cursor = b.hidden ? "" : "zoom-in"; });
      undo.push(() => { b.remove(); svg.removeEventListener("click", go); });
    }
    // Công thức dài: thu chữ cho vừa, không nhỏ hơn 60% (quá mức đó thì vẫn vuốt ngang được)
    for (const box of document.querySelectorAll<HTMLElement>(".eq > .fig-scroll")) fit.push(() => {
      box.style.fontSize = "";
      const k = box.clientWidth / box.scrollWidth;
      if (k < 1) box.style.fontSize = `${Math.max(0.6, k * 0.98)}em`;
    });
    const all = () => fit.forEach((f) => f());
    all();
    void document.fonts?.ready.then(all);
    addEventListener("resize", all);
    return () => { removeEventListener("resize", all); undo.forEach((f) => f()); };
  }, [dep, lang]);
  return null;
}
