// Vẽ cấu trúc phân tử từ SMILES; chỉ tải thư viện ở bài có khối molecule.
import { useEffect } from "react";
export function Molecules({ dep }: { dep: string }) {
  useEffect(() => {
    const els = [...document.querySelectorAll<HTMLElement>(".mol[data-smiles]")]; if (!els.length) return;
    let off = false;
    void import("smiles-drawer").then((m) => {
      if (off) return;
      const D = ((m as { default?: unknown }).default ?? m) as { SmiDrawer: new (o: object) => { draw: (s: string, el: Element, theme: string, ok?: null, err?: (e: unknown) => void) => void } };
      const dark = document.documentElement.dataset.mode === "dark" || (!document.documentElement.dataset.mode && matchMedia("(prefers-color-scheme: dark)").matches);
      for (const el of els) {
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"); svg.setAttribute("role", "img"); svg.setAttribute("aria-label", el.dataset.smiles!);
        const code = el.querySelector("code");
        el.querySelector("svg")?.remove(); el.insertBefore(svg, el.firstChild);
        // Không vẽ được thì bỏ khung trống, người đọc vẫn thấy chuỗi SMILES
        try { new D.SmiDrawer({ width: 360, height: 260, bondThickness: 1.4 }).draw(el.dataset.smiles!, svg, dark ? "dark" : "light", null, () => svg.remove()); code?.classList.add("sr-only"); } catch { svg.remove(); code?.classList.remove("sr-only"); }
      }
    }).catch(() => undefined);
    return () => { off = true; };
  }, [dep]);
  return null;
}
