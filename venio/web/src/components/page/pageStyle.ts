import { type PageDesign, textureImage, theme } from "@/lib/page-design";
import "./page.css";

/** Variables et fond d'une page : partagé avec les miniatures du studio et les pages ouvertes depuis un message. */
export function pageStyle(d: PageDesign) {
  const th = theme(d), tex = textureImage(d.texture, th.colors.ink, th.colors.accent, d.seed), back = tex ? { backgroundImage: tex.image, backgroundSize: tex.size } : undefined;
  return { th, back, style: { ...th.vars, ...back } as React.CSSProperties };
}
