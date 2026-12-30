"use client";
// Le décor du site : un bureau modélisé en 3D (scripts/decor), photographié une fois par lumière.
// On affiche d'abord de simples photos. Sur ordinateur, une couche WebGL2 légère prend le relais : elle dose chaque lampe
// séparément et donne du relief au pointeur. Rien ne tourne en boucle : on ne redessine que quand quelque chose change.
import { useEffect, useImperativeHandle, useRef, type Ref } from "react";
import { calm } from "@/lib/motion";
import INFO from "@/content/decor.json";

export type Lumieres = { ville: number; lampe: number; ecran: number; appel: number; aube?: number };
export type DecorRef = { regler: (l: Partial<Lumieres>, zoom?: number) => void; coins: () => [number, number][] | null };
export type Vue = keyof typeof INFO;
type Cadre = { w: number; h: number; dalle?: number[][] };
const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const fichier = (vue: string, haut: boolean, n: string, ext = "avif") => `${base}/decor/${vue}${haut ? "-p" : ""}-${n}.${ext}`;

const SOMMET = `#version 300 es
in vec2 a;out vec2 v;void main(){v=a*.5+.5;gl_Position=vec4(a,0.,1.);}`;
const FRAGMENT = `#version 300 es
precision highp float;in vec2 v;out vec4 s;uniform sampler2D c0,c1,c2,c3,c4,c5;uniform vec4 l;uniform vec2 k,o,m;uniform float z,f,aube;
vec3 lin(vec3 e){e=pow(e,vec3(2.2));return e/max(1.-e*.94,.02);}
vec3 film(vec3 x){x*=1.15;return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
void main(){vec2 u=vec2(v.x,1.-v.y);u=(u-.5)/z+.5;u=u*k+o;float d=texture(c4,u).r;u+=m*(d-f);d=texture(c4,u).r;u+=m*(d-f)*.35;
 vec3 x=lin(texture(c0,u).rgb)*l.x+lin(texture(c1,u).rgb)*l.y+lin(texture(c2,u).rgb)*l.z+lin(texture(c3,u).rgb)*l.w;
 x+=(lin(textureLod(c1,u,5.).rgb)+lin(textureLod(c1,u,6.6).rgb))*l.y*.045+lin(textureLod(c3,u,6.).rgb)*l.w*.05;
 vec3 r=pow(film(x),vec3(1./2.2));if(aube>0.)r=mix(r,texture(c5,u).rgb,aube);s=vec4(r+(h(gl_FragCoord.xy)-.5)*.012,1.);}`;

/** `photos` : images empilées, la première sert de base ; les suivantes sont révélées par la feuille de style de la scène. */
export function Decor({ vue, ref, reglage, photos, focus = 0.5, prioritaire, position = "50% 50%", relief = true, apres = 0, className }:
  { vue: Vue; ref?: Ref<DecorRef>; reglage: Lumieres; photos: string[]; focus?: number; prioritaire?: boolean; position?: string; relief?: boolean; apres?: number; className?: string }) {
  const boite = useRef<HTMLDivElement>(null), toile = useRef<HTMLCanvasElement>(null);
  const etat = useRef({ aube: 0, ...reglage, z: 1 }), redessiner = useRef<() => void>(() => {});
  const cadres = INFO[vue] as unknown as { l: Cadre; p?: Cadre };
  const [px, py] = position.split(" ").map((x) => parseFloat(x) / 100);

  useImperativeHandle(ref, () => ({
    regler(l, zoom) { Object.assign(etat.current, l); if (zoom !== undefined) etat.current.z = zoom; redessiner.current(); },
    /** Où tombent, dans le cadre, les quatre coins de l'écran du téléphone : on y pose une vraie interface. */
    coins() {
      const b = boite.current; if (!b) return null;
      const W = b.clientWidth, H = b.clientHeight, d = window.innerWidth <= window.innerHeight && cadres.p ? cadres.p : cadres.l, s = Math.max(W / d.w, H / d.h);
      return d.dalle?.map(([x, y]) => [x * d.w * s + (W - d.w * s) * px, y * d.h * s + (H - d.h * s) * py] as [number, number]) ?? null;
    },
  }), [cadres, px, py]);

  useEffect(() => {
    const b = boite.current!, c = toile.current!, dim = cadres.l, avecAube = photos.includes("aube");
    const net = (navigator as { connection?: { saveData?: boolean } }).connection;
    if (!relief || calm() || net?.saveData || window.innerWidth < 900 || window.innerWidth <= window.innerHeight || !window.matchMedia("(pointer: fine)").matches) return;
    let gl: WebGL2RenderingContext | null = null, raf = 0, fini = false, vu = false, demandee = false, pret = false, mx = 0, my = 0, dx = 0, dy = 0;
    const lieu: Record<string, WebGLUniformLocation | null> = {};
    const trace = () => {
      raf = 0;
      if (!gl || !pret || !vu || b.closest(".en-plongee")) return;   // pendant le zoom, l'image se fige : seul le mouvement compte
      dx += (mx - dx) * 0.07; dy += (my - dy) * 0.07;
      const e = etat.current, W = b.clientWidth, H = b.clientHeight, q = Math.min(window.devicePixelRatio || 1, Math.max(1, dim.w / W)), w = Math.round(W * q), h = Math.round(H * q);
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; gl.viewport(0, 0, w, h); }
      const s = Math.max(W / dim.w, H / dim.h), kx = W / (dim.w * s), ky = H / (dim.h * s);
      gl.uniform4f(lieu.l, e.ville, e.lampe, e.ecran, e.appel); gl.uniform2f(lieu.k, kx, ky); gl.uniform2f(lieu.o, (1 - kx) * px, (1 - ky) * py);
      gl.uniform2f(lieu.m, dx * 0.012, dy * 0.008); gl.uniform1f(lieu.z, e.z); gl.uniform1f(lieu.f, focus); gl.uniform1f(lieu.aube, avecAube ? e.aube : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (Math.abs(mx - dx) + Math.abs(my - dy) > 0.002) demande();
    };
    const demande = () => { if (!raf) raf = requestAnimationFrame(trace); };
    redessiner.current = demande;
    const charger = (src: string) => new Promise<HTMLImageElement>((ok, non) => { const i = new Image(); i.onload = () => i.decode().then(() => ok(i), () => ok(i)); i.onerror = non; i.src = src; });
    const lancer = async () => {
      if (demandee) return;
      demandee = true;
      try {
        const images = await Promise.all([...["ville", "lampe", "ecran", "appel"].map((n) => fichier(vue, false, n)), fichier(vue, false, "relief", "webp"), ...(avecAube ? [fichier(vue, false, "aube")] : [])].map(charger));
        const g = fini ? null : c.getContext("webgl2", { alpha: false, antialias: false, powerPreference: "low-power" });
        if (!g) return;
        const prog = g.createProgram()!;
        for (const [type, code] of [[g.VERTEX_SHADER, SOMMET], [g.FRAGMENT_SHADER, FRAGMENT]] as const) { const s = g.createShader(type)!; g.shaderSource(s, code); g.compileShader(s); g.attachShader(prog, s); }
        g.linkProgram(prog);
        if (!g.getProgramParameter(prog, g.LINK_STATUS)) return;
        g.useProgram(prog); g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
        const a = g.getAttribLocation(prog, "a"); g.enableVertexAttribArray(a); g.vertexAttribPointer(a, 2, g.FLOAT, false, 0, 0);
        for (const n of ["l", "k", "o", "m", "z", "f", "aube"]) lieu[n] = g.getUniformLocation(prog, n);
        images.forEach((im, n) => {
          g.activeTexture(g.TEXTURE0 + n); g.bindTexture(g.TEXTURE_2D, g.createTexture());
          for (const [k2, v2] of [[g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE], [g.TEXTURE_MAG_FILTER, g.LINEAR]] as const) g.texParameteri(g.TEXTURE_2D, k2, v2);
          g.texImage2D(g.TEXTURE_2D, 0, g.RGB, g.RGB, g.UNSIGNED_BYTE, im);
          if (n === 1 || n === 3) g.generateMipmap(g.TEXTURE_2D);
          g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, n === 1 || n === 3 ? g.LINEAR_MIPMAP_LINEAR : g.LINEAR);
          g.uniform1i(g.getUniformLocation(prog, `c${n}`), n);
        });
        gl = g; pret = true; demande();
        setTimeout(() => { if (!fini) b.dataset.relief = ""; }, Math.max(60, apres - performance.now()));
      } catch { /* image manquante ou format non lu : les photos restent affichées */ }
    };
    const bouge = (ev: PointerEvent) => { mx = (ev.clientX / window.innerWidth) * 2 - 1; my = (ev.clientY / window.innerHeight) * 2 - 1; if (vu) demande(); };
    const io = new IntersectionObserver(([e]) => {
      vu = e.isIntersecting;
      if (!vu) return;
      demande();
      if (!demandee) { if ("requestIdleCallback" in window) window.requestIdleCallback(() => void lancer(), { timeout: 2000 }); else setTimeout(() => void lancer(), 400); }
    }, { rootMargin: "50% 0px" });
    io.observe(b);
    window.addEventListener("pointermove", bouge, { passive: true });
    window.addEventListener("resize", demande);
    return () => { fini = true; io.disconnect(); cancelAnimationFrame(raf); window.removeEventListener("pointermove", bouge); window.removeEventListener("resize", demande); redessiner.current = () => {}; gl?.getExtension("WEBGL_lose_context")?.loseContext(); delete b.dataset.relief; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vue]);

  return (
    <div ref={boite} aria-hidden className={`decor ${className ?? ""}`}>
      {photos.map((n, i) => (
        <picture key={n} data-photo={n}>
          {cadres.p && <source media="(max-aspect-ratio: 1/1)" type="image/avif" srcSet={fichier(vue, true, n)} />}
          {cadres.p && <source media="(max-aspect-ratio: 1/1)" srcSet={fichier(vue, true, n, "webp")} />}
          <source type="image/avif" srcSet={fichier(vue, false, n)} />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={fichier(vue, false, n, "webp")} alt="" loading={prioritaire ? "eager" : "lazy"} fetchPriority={prioritaire && i === 0 ? "high" : undefined} decoding="async" style={{ objectPosition: position }} />
        </picture>))}
      <canvas ref={toile} />
    </div>
  );
}
