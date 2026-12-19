import { useLayoutEffect, useRef } from "react";

/** MathJax draws its text a little smaller than the fonts around it. */
const SCALE = 1.08;
/** One em in the coordinates of the drawing. */
const EM = 1000;

/** The sanitized drawing, sized for the text around it. It keeps nothing that the styles of the app could match. */
export function formulaSvg(source: string): SVGSVGElement | null {
  const root = new DOMParser().parseFromString(source, "image/svg+xml").documentElement as unknown as SVGSVGElement;
  const [x, y, width, height] = (root.getAttribute("viewBox") ?? "").trim().split(/[\s,]+/).map(Number);
  if (root.localName !== "svg" || ![x, y].every(Number.isFinite) || !(width > 0 && height > 0)) return null;
  for (const element of [root, ...root.querySelectorAll("*")]) {
    for (const { name } of [...element.attributes]) {
      if (/^(?:id|class|role|data-.*|aria-.*)$/.test(name)) element.removeAttribute(name);
    }
  }
  const em = (value: number) => `${Number(((value / EM) * SCALE).toFixed(3))}em`;
  root.removeAttribute("color");
  root.setAttribute("width", em(width));
  root.setAttribute("height", em(height));
  root.setAttribute("aria-hidden", "true");
  root.style.verticalAlign = em(-(y + height));
  return document.importNode(root, true);
}

export function FormulaDrawing({ svg }: { svg: SVGSVGElement }) {
  const drawing = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => drawing.current?.replaceChildren(svg), [svg]);
  return <span ref={drawing} />;
}
