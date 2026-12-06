import { COLOR_SCHEME_MEDIA } from "./server.js";

/**
 * Observe theme changes affecting `element` — including ancestor `class`, `data-theme`,
 * and `style` mutations (crossing ShadowRoot boundaries) as well as OS `prefers-color-scheme` changes.
 * Useful for redrawing Canvas, WebGL, SVG, or chart components when the effective palette changes.
 */
export function observeTheme(element: Element, onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  for (let node: Element | null = element; node; ) {
    observer.observe(node, { attributes: true, attributeFilter: ["class", "data-theme", "style"] });
    const root: Node = node.getRootNode();
    node = node.parentElement ?? (root instanceof ShadowRoot ? root.host : null);
  }
  const media = element.ownerDocument.defaultView?.matchMedia(COLOR_SCHEME_MEDIA);
  media?.addEventListener("change", onChange);
  return () => {
    media?.removeEventListener("change", onChange);
    observer.disconnect();
  };
}
