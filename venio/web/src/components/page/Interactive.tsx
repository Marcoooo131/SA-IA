"use client";
// Parties vivantes de la page publique : diaporama, galerie, avant/après, choix d'une prestation, bouton toujours accessible.
import { ChevronLeft, ChevronRight, MoveHorizontal, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { BeforeAfter, GalleryStyle, Photo } from "@/lib/page-design";
import { Pic, photoUrl } from "./Pic";

export function Slideshow({ slug, photos, still }: { slug: string; photos: Photo[]; still?: boolean }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (still || photos.length < 2 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => { if (!document.hidden) setI((x) => (x + 1) % photos.length); }, 6000);
    return () => clearInterval(t);
  }, [photos.length, still]);
  return (
    <div className="pp-deep absolute inset-0 overflow-hidden">
      {photos.map((p, k) => (
        <div key={p.id.slice(-40)} data-on={k === i || undefined} aria-hidden={k !== i} className="pp-slide absolute inset-0 transition-opacity duration-1000" style={{ opacity: k === i ? 1 : 0 }}>
          {(k === 0 || !still) && <Pic slug={slug} photo={p} eager={k === 0} className="h-full w-full object-cover" sizes="100vw" />}
        </div>
      ))}
    </div>
  );
}

export function Gallery({ slug, photos, look }: { slug: string; photos: Photo[]; look: GalleryStyle }) {
  const [open, setOpen] = useState<number | null>(null);
  const btn = (p: Photo, i: number, cls: string, inner: React.ReactNode, style?: React.CSSProperties) => (
    <button key={p.id.slice(-40)} type="button" onClick={() => setOpen(i)} aria-label={p.text ? `Agrandir : ${p.text}` : `Agrandir la photo ${i + 1}`} className={cls} style={style}>{inner}</button>
  );
  const cap = (p: Photo) => p.text && <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent p-3 pt-10 text-left text-sm text-white">{p.text}</span>;
  return (
    <>
      {look === "pellicule" ? (
        <div className="pp-film -mx-5 px-5 md:-mx-10 md:px-10" tabIndex={0} role="region" aria-label="Photos, à faire défiler">
          {photos.map((p, i) => btn(p, i, "relative h-[22rem] overflow-hidden rounded-card md:h-[28rem]", <><Pic slug={slug} photo={p} className={`h-full w-auto object-cover ${i % 3 === 1 ? "aspect-[4/5]" : "aspect-[3/4] md:aspect-[4/3]"}`} sizes="70vw" />{cap(p)}</>))}
        </div>
      ) : look === "polaroids" ? (
        <div className="flex flex-wrap justify-center gap-x-3 gap-y-6 py-4 md:gap-x-5">
          {photos.map((p, i) => btn(p, i, "pp-polaroid relative w-[44%] max-w-60 md:w-56", <><Pic slug={slug} photo={p} small className="aspect-square w-full object-cover" /><span className="block min-h-9 px-1 py-2 text-center text-lg leading-tight" style={{ fontFamily: '"Caveat Variable", cursive' }}>{p.text}</span></>, { ["--r" as string]: `${[-4, 3, -2, 5, -3, 2][i % 6]}deg`, marginTop: `${[0, 14, 4, 20, 8][i % 5]}px` }))}
        </div>
      ) : look === "panorama" ? (
        <div className="space-y-4 md:space-y-8">
          {photos.map((p, i) => (
            <figure key={p.id.slice(-40)} className={i % 2 ? "md:ml-auto md:w-4/5" : "md:w-4/5"}>
              {btn(p, i, "block w-full overflow-hidden rounded-card", <Pic slug={slug} photo={p} className="aspect-[4/3] w-full object-cover md:aspect-[16/9]" sizes="(min-width: 768px) 60vw, 100vw" />)}
              {p.text && <figcaption className={`mt-2 text-sm text-ink-muted ${i % 2 ? "md:text-right" : ""}`}>{p.text}</figcaption>}
            </figure>
          ))}
        </div>
      ) : (
        <div className="grid grid-flow-dense auto-rows-[42vw] grid-cols-2 gap-2 md:auto-rows-[13rem] md:grid-cols-4 md:gap-3">
          {photos.map((p, i) => { const big = photos.length > 2 && i === 0, gaps = (4 - ((photos.length + (photos.length > 2 ? 3 : 0)) % 4)) % 4, wide = !big && i >= photos.length - gaps;   // la grille finit toujours pleine
            return btn(p, i, `relative overflow-hidden rounded-card ${big ? "col-span-2 row-span-2" : wide ? "col-span-2" : ""}`, <><Pic slug={slug} photo={p} small={!big} className="h-full w-full object-cover" sizes={big ? "(min-width: 768px) 40vw, 100vw" : undefined} />{cap(p)}</>); })}
        </div>
      )}
      {open !== null && <Lightbox slug={slug} photos={photos} start={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function Lightbox({ slug, photos, start, onClose }: { slug: string; photos: Photo[]; start: number; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [i, setI] = useState(start);
  const x0 = useRef(0);
  const go = useCallback((d: number) => setI((v) => (v + d + photos.length) % photos.length), [photos.length]);
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal(); }, []);
  const p = photos[i], nav = "absolute top-1/2 grid h-12 w-12 -translate-y-1/2 place-items-center rounded-full bg-white/15 text-white hover:bg-white/30";
  return (
    <dialog ref={ref} className="pp-lightbox" aria-label="Photo agrandie" onClose={onClose} onClick={(e) => { if (e.target === e.currentTarget) ref.current?.close(); }}
      onKeyDown={(e) => { if (e.key === "ArrowRight") go(1); if (e.key === "ArrowLeft") go(-1); }}
      onTouchStart={(e) => { x0.current = e.touches[0].clientX; }} onTouchEnd={(e) => { const dx = e.changedTouches[0].clientX - x0.current; if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1); }}>
      <figure className="flex h-full flex-col items-center justify-center gap-3 p-4" onClick={(e) => { if (e.target === e.currentTarget) ref.current?.close(); }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photoUrl(slug, p.id)} alt={p.text ?? ""} className="max-h-[82dvh] max-w-full object-contain" />
        <figcaption className="text-center text-sm">{p.text}{photos.length > 1 && <span className="block opacity-70">{i + 1} sur {photos.length}</span>}</figcaption>
      </figure>
      <button type="button" aria-label="Fermer" onClick={() => ref.current?.close()} className="absolute right-3 top-3 grid h-12 w-12 place-items-center rounded-full bg-white/15 text-white hover:bg-white/30"><X className="h-6 w-6" /></button>
      {photos.length > 1 && <><button type="button" aria-label="Photo précédente" onClick={() => go(-1)} className={`${nav} left-3`}><ChevronLeft /></button><button type="button" aria-label="Photo suivante" onClick={() => go(1)} className={`${nav} right-3`}><ChevronRight /></button></>}
    </dialog>
  );
}

export function Compare({ slug, pair }: { slug: string; pair: BeforeAfter }) {
  const [v, setV] = useState(50);
  return (
    <figure>
      <div className="pp-compare aspect-[4/5]">
        <Pic slug={slug} photo={pair.after} alt="Après" className="h-full w-full object-cover" sizes="(min-width: 768px) 45vw, 100vw" />
        <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - v}% 0 0)` }}><Pic slug={slug} photo={pair.before} alt="Avant" className="h-full w-full object-cover" sizes="(min-width: 768px) 45vw, 100vw" /></div>
        <span className="absolute left-3 top-3 rounded bg-black/65 px-2 py-1 text-xs font-medium text-white" style={{ opacity: v > 18 ? 1 : 0 }}>Avant</span>
        <span className="absolute right-3 top-3 rounded bg-black/65 px-2 py-1 text-xs font-medium text-white" style={{ opacity: v < 82 ? 1 : 0 }}>Après</span>
        <input type="range" min={0} max={100} value={v} onChange={(e) => setV(Number(e.target.value))} aria-label={`Comparer avant et après${pair.text ? ` : ${pair.text}` : ""}`} />
        <span aria-hidden className="pp-grip pointer-events-none absolute inset-y-0 w-0.5 bg-white" style={{ left: `${v}%` }}><span className="absolute left-1/2 top-1/2 grid h-11 w-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white text-black shadow-lg"><MoveHorizontal className="h-5 w-5" /></span></span>
      </div>
      {pair.text && <figcaption className="mt-2 text-sm text-ink-muted">{pair.text}</figcaption>}
    </figure>
  );
}

/** Toucher une prestation : on descend à la réservation, déjà remplie avec ce choix. */
export function PickService({ serviceKey, className, children }: { serviceKey: string; className?: string; children: React.ReactNode }) {
  return <button type="button" className={className} onClick={() => {
    window.dispatchEvent(new CustomEvent("veanio:prestation", { detail: serviceKey }));
    document.getElementById("reserver")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }}>{children}</button>;
}

/** Sur téléphone : un bouton reste en bas de l'écran tant que la réservation n'est pas visible. */
export function StickyBook({ label }: { label: string }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const target = document.getElementById("reserver"), hero = document.querySelector(".pp-hero");
    if (!target || !hero) return;
    const seen = new Map<Element, boolean>([[target, false], [hero, true]]);
    const io = new IntersectionObserver((l) => { l.forEach((e) => seen.set(e.target, e.isIntersecting)); setShow(![...seen.values()].some(Boolean)); }, { rootMargin: "-20% 0px -15% 0px" });
    io.observe(target); io.observe(hero);
    return () => io.disconnect();
  }, []);
  return (
    <div className={`fixed inset-x-0 bottom-0 z-40 p-3 pb-[calc(.75rem+env(safe-area-inset-bottom))] transition-transform duration-300 md:hidden ${show ? "" : "translate-y-full"}`} aria-hidden={!show}>
      <a href="#reserver" tabIndex={show ? 0 : -1} className="pp-cta w-full shadow-float">{label}</a>
    </div>
  );
}
