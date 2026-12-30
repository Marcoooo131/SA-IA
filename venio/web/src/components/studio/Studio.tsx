"use client";
// Studio : le professionnel compose sa page et la voit changer en direct, sur téléphone comme sur ordinateur.
import { Dices, ExternalLink, Eye, Maximize2, Minimize2, Monitor, Pipette, Play, Redo2, Smartphone, Undo2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useMe } from "@/components/AppShell";
import { coversOf } from "@/components/PublicPage";
import { HEROES } from "@/components/page/Heroes";
import type { PreviewMessage } from "@/components/page/PagePreview";
import { photoUrl } from "@/components/page/Pic";
import { pageStyle } from "@/components/page/pageStyle";
import { hasContent } from "@/components/page/Sections";
import { Alert, Button, Field, IconButton, Input, Spinner, Toggle, cx, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { CORNERS, type Colors, FONTS, GALLERIES, HERO, INTROS, MASKS, MOTIONS, type Mood, PALETTES, type PageDesign, type SectionKey, type StoredDesign, TEMPLATES, TEXTURES, TONES, type Template, type TeamMember, blockOf, colorsOf, compose, fromBrand, resolveDesign, textureImage, theme } from "@/lib/page-design";
import type { PublicPageData } from "@/lib/public";
import { publicPagePath, withBase } from "@/lib/routes";
import { Group, Pick } from "./fields";
import { PhotosTab } from "./PhotosTab";
import { colorsFromPhoto } from "./photos";
import { CreateTab, type Draft } from "./CreateTab";
import { SectionsTab } from "./SectionsTab";
import { TextsTab } from "./TextsTab";

const TABS = [["creer", "Créer"], ["modele", "Modèle"], ["couleurs", "Couleurs"], ["textes", "Textes"], ["photos", "Photos"], ["style", "Police et formes"], ["animations", "Animations"], ["rubriques", "Rubriques"]] as const;
type Tab = (typeof TABS)[number][0];
type Member = TeamMember & { visible: boolean };
type Loaded = { page: PublicPageData; team: Member[]; stored: StoredDesign | null };
const items = <K extends string>(o: Record<K, string | { label: string; text?: string }>) => (Object.keys(o) as K[]).map((value) => { const v = o[value] as string | { label: string; text?: string }; return typeof v === "string" ? { value, label: v } : { value, label: v.label, text: v.text }; });
const clean = (d: PageDesign, tagline: string, description: string): Draft => { const { auto: _a, ...rest } = d as PageDesign & { auto?: boolean }; return { ...rest, tagline, description }; };

export function Studio() {
  const me = useMe(), router = useRouter(), toast = useToast();
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState("");
  const [past, setPast] = useState<Draft[]>([]);
  const [next, setNext] = useState<Draft[]>([]);
  const [d, setD] = useState<Draft | null>(null);
  const [saved, setSaved] = useState("");
  const [tab, setTab] = useState<Tab>("creer");
  const [busy, setBusy] = useState(false);
  const [section, setSection] = useState<SectionKey | null>(null);
  const [online, setOnline] = useState<Draft | null>(null), [compare, setCompare] = useState(false);      // la page en ligne, pour comparer
  const [asked, setAsked] = useState<string | null>(null);
  const [show, setShow] = useState<{ at: number; key: string } | null>(null);
  const [replay, setReplay] = useState(0);
  const lastPush = useRef(0), tabs = useRef<HTMLDivElement>(null);
  useEffect(() => { tabs.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" }); }, [tab]);

  useEffect(() => {
    const slug = me.tenant.slug;
    Promise.all([
      api<{ name: string; vertical: string; timezone: string; branding: PublicPageData["branding"]; public_profile: PublicPageData["profile"]; city: string | null; postal_code: string | null }>("/settings/profile"),
      api<(PublicPageData["services"][number] & { is_active: boolean })[]>("/settings/services"),
      api<{ design: StoredDesign | null; team: Member[] }>("/settings/page"),
      api<{ summary: PublicPageData["rating"] }>(`/public/${slug}/reviews`).catch(() => ({ summary: null })),
    ]).then(([p, s, x, r]) => {
      const stored = x.design ?? null, design = clean(resolveDesign(stored, p.branding), p.public_profile.tagline ?? "", p.public_profile.description ?? "");
      setData({ stored, team: x.team, page: { slug, name: p.name, vertical: p.vertical, timezone: p.timezone, accepting_bookings: true, branding: p.branding, profile: p.public_profile, services: s.filter((y) => y.is_active), flow: null, rating: r.summary,
        directory: p.city ? { listed: true, city: p.city, postal_code: p.postal_code } : null } });
      setD(design); setOnline(design); setSaved(stored && !stored.auto ? JSON.stringify(design) : "");
      setAsked(new URLSearchParams(window.location.search).get("idee"));
      if (stored && !stored.auto && !window.location.search.includes("idee=")) setTab("modele");
    }).catch((e) => setError(errorMessage(e)));
  }, [me.tenant.slug]);

  /** Chaque changement peut être annulé ; la frappe au clavier est regroupée. */
  const set = useCallback((patch: Partial<Draft>, where?: string) => {
    setCompare(false);
    setD((cur) => {
      if (!cur) return cur;
      const now = Date.now();
      if (now - lastPush.current > 700) setPast((l) => [...l.slice(-40), cur]);
      lastPush.current = now; setNext([]);
      return { ...cur, ...patch };
    });
    if (where) setShow({ at: Date.now() + Math.random(), key: where });
  }, []);
  const undo = () => { const p = past[past.length - 1]; if (!p || !d) return; setPast(past.slice(0, -1)); setNext([d, ...next]); setD(p); lastPush.current = 0; };
  const redo = () => { const n = next[0]; if (!n || !d) return; setNext(next.slice(1)); setPast([...past, d]); setD(n); lastPush.current = 0; };
  const dirty = !!d && JSON.stringify(d) !== saved && (past.length > 0 || saved === "");
  useEffect(() => {
    if (!past.length) return;
    const warn = (e: BeforeUnloadEvent) => { if (dirty) e.preventDefault(); };
    window.addEventListener("beforeunload", warn); return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, past.length]);

  const page = useMemo<PublicPageData | null>(() => data && d && dress(data, d), [data, d]);
  const before = useMemo(() => (data && online && compare ? dress(data, online) : null), [data, online, compare]);
  // Une partie de l'aperçu est touchée : ses réglages s'ouvrent.
  const touch = useCallback((key: string) => { if (key === "haut") setTab("textes"); else { setTab("rubriques"); setSection(key as SectionKey); } }, []);

  if (error) return <Frame><div className="p-6"><Alert>{error}</Alert></div></Frame>;
  if (!data || !d || !page) return <Frame><div className="grid h-full place-items-center text-ink-muted"><Spinner label="Ouverture du studio…" /></div></Frame>;
  const slug = page.slug, covers = coversOf(page, d.covers), c = colorsOf(d);

  const surprise = () => {
    const x = compose(Math.floor(Math.random() * 2_000_000_000) + 1, page.vertical), old = new Map(d.sections.map((s) => [s.key, s])), own = d.sections.filter((s) => blockOf(d, s.key));
    const sections: PageDesign["sections"] = x.sections.map((s) => ({ ...s, on: old.get(s.key)?.on ?? s.on, title: old.get(s.key)?.title })); sections.splice(2, 0, ...own);
    set({ ...x, hero: { ...x.hero, over: d.hero.over }, sections }, "haut"); setReplay((r) => r + 1);
  };
  const save = async () => {
    setBusy(true);
    const { tagline, description, ...rest } = d, raw = colorsOf(d);
    const design = { ...rest, questions: d.questions.filter((q) => q.q.trim() && q.a.trim()), blocks: d.blocks.map((b) => ({ ...b, items: b.items.filter((x) => x.t.trim()) })) };
    try {
      const r = await api<{ design: PageDesign }>("/settings/page", { method: "PUT", body: { design, tagline, description, primary_color: raw.brand, accent_color: raw.accent } });
      const fresh = clean(resolveDesign(r.design), tagline.trim(), description.trim()); setD(fresh); setOnline(fresh); setData({ ...data, stored: r.design }); setSaved(JSON.stringify(fresh)); setPast([]); setNext([]); toast("Votre page est en ligne.");
    } catch (e) { toast(errorMessage(e), "error"); }
    setBusy(false);
  };
  const close = () => { if (dirty && past.length && !window.confirm("Quitter sans enregistrer vos changements ?")) return; router.push("/app/ma-page"); };
  const play = (patch: Partial<Draft>) => { set(patch, "haut"); setReplay((r) => r + 1); };

  const missing = [
    !covers.length && !d.gallery.length && { label: "Une photo du lieu ou de votre travail", tab: "photos" }, !d.tagline && { label: "Une phrase d'accueil", tab: "textes" }, !d.description && { label: "Quelques mots de présentation", tab: "textes" },
    !d.questions.length && { label: "Une ou deux questions fréquentes", tab: "textes" }, !page.profile.opening_hours && { label: "Vos horaires", tab: "", href: "/app/ma-page" }, !page.services.some((s) => s.price_cents != null || s.price_display) && { label: "Vos prix", tab: "", href: "/app/parametres?onglet=prestations" },
  ].filter(Boolean) as { label: string; tab: string; href?: string }[];

  return (
    <Frame>
      <div className="flex h-full flex-col md:grid md:grid-cols-[27rem_1fr]">
        <Preview compare={compare} onCompare={online && past.length > 0 ? () => setCompare(!compare) : undefined} onTouch={touch} message={{ type: "veanio:page", page: before ?? page, replay, show: show?.key, at: show?.at }} onReplay={() => { setShow({ at: Date.now(), key: "haut" }); setReplay((r) => r + 1); }} />
        <div className="flex min-h-0 flex-1 flex-col border-line bg-paper md:order-first md:border-r">
          <header className="order-first flex items-center gap-1 border-b border-line bg-surface px-2 py-2 max-md:order-last max-md:border-b-0 max-md:border-t max-md:pb-[calc(8px+env(safe-area-inset-bottom))]">
            <IconButton label="Fermer le studio" onClick={close}><X className="h-5 w-5" /></IconButton>
            <IconButton label="Annuler" disabled={!past.length} onClick={undo}><Undo2 className="h-5 w-5" /></IconButton>
            <IconButton label="Rétablir" disabled={!next.length} onClick={redo}><Redo2 className="h-5 w-5" /></IconButton>
            <a href={withBase(publicPagePath(slug))} target="_blank" rel="noreferrer" aria-label="Voir ma page en ligne" title="Voir ma page en ligne" className="inline-grid h-9 w-9 place-items-center rounded-control text-ink-muted hover:bg-sunken hover:text-ink"><ExternalLink className="h-5 w-5" /></a>
            <Button className="ml-auto" loading={busy} disabled={!dirty} onClick={save}>{dirty ? "Enregistrer" : "Enregistré"}</Button>
          </header>
          <div ref={tabs} role="tablist" aria-label="Réglages de la page" className="flex shrink-0 gap-1 overflow-x-auto border-b border-line bg-surface px-3 py-2 [scrollbar-width:none]">
            {TABS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cx("whitespace-nowrap rounded-full px-3.5 py-2 text-sm font-medium", tab === k ? "bg-ink text-white" : "text-ink-muted hover:bg-sunken")}>{l}</button>)}
          </div>
          <div key={tab} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4">
            {tab === "creer" && <CreateTab d={d} vertical={page.vertical} first={asked} missing={missing} onGo={(t) => setTab(t as Tab)} onMade={(x) => { setAsked(null); set(x, "haut"); setReplay((n) => n + 1); }} />}
            {tab === "textes" && <TextsTab d={d} set={set} />}
            {tab === "modele" && (
              <div className="space-y-4">
                
                <button type="button" onClick={surprise} className="flex w-full items-center gap-3 rounded-card border border-ink bg-surface p-3.5 text-left hover:bg-sunken"><Dices aria-hidden className="h-6 w-6 shrink-0" /><span><span className="block font-semibold">Surprenez-moi</span><span className="block text-sm text-ink-muted">Une composition complète, adaptée à votre métier. Vos photos et vos textes restent.</span></span></button>
                <ul className="grid grid-cols-2 gap-3">{(Object.keys(TEMPLATES) as Template[]).map((t) => <li key={t}><TemplateCard t={t} on={d.template === t} page={page} d={d} onPick={() => set({ template: t }, "haut")} /></li>)}</ul>
                {d.template === "libre" && <HeroShapeEditor d={d} set={set} />}
              </div>)}
            {tab === "couleurs" && <ColorsTab d={d} c={c} cover={covers[0] ?? d.gallery[0]} slug={slug} set={set} />}
            {tab === "photos" && <PhotosTab d={d} set={set} slug={slug} vertical={page.vertical} team={data.team} />}
            {tab === "style" && (
              <div>
                <Group title="Police"><Pick label="Police" cols="grid-cols-2" value={d.font} onChange={(font) => set({ font }, "haut")} items={Object.entries(FONTS).map(([value, f]) => ({ value, label: f.label, text: f.text, visual: <span aria-hidden className="mb-1.5 block truncate text-ink" style={{ fontFamily: f.display, fontWeight: f.weight, letterSpacing: f.track, fontSize: `${1.45 * f.size}rem`, lineHeight: 1.25, textTransform: f.upper ? "uppercase" : undefined }}>{page.name}</span> }))} /></Group>
                <Group title="Coins"><Pick label="Coins" value={d.corners} onChange={(corners) => set({ corners })} items={items(CORNERS).map((x) => ({ ...x, visual: <span aria-hidden className="mb-2 h-8 w-full border-l-2 border-t-2 border-ink" style={{ borderTopLeftRadius: CORNERS[x.value].frame }} /> }))} /></Group>
                <Group title="Découpe des photos"><Pick label="Découpe des photos" value={d.mask} onChange={(mask) => set({ mask })} items={items(MASKS).map((x) => ({ ...x, visual: <span aria-hidden className={cx("pp-mask mx-auto mb-2 block h-14 bg-ink/80", x.value === "cercle" ? "w-14" : "w-11")} data-mask={x.value} style={x.value === "biseau" ? { clipPath: "polygon(0 0,72% 0,100% 22%,100% 100%,28% 100%,0 78%)" } : undefined} /> }))} /></Group>
                <Group title="Fond"><Pick label="Fond" value={d.texture} onChange={(texture) => set({ texture })} items={items(TEXTURES).map((x) => { const t = textureImage(x.value, c.ink, c.accent, d.seed); return { ...x, visual: <span aria-hidden className="mb-2 block h-12 w-full rounded-control border border-line" style={{ backgroundColor: c.bg, ...(t ? { backgroundImage: t.image, backgroundSize: t.size } : {}) }} /> }; })} /></Group>
                <Group title="Galerie"><Pick label="Présentation de la galerie" cols="grid-cols-2" value={d.gallery_style} onChange={(gallery_style) => set({ gallery_style }, "galerie")} items={items(GALLERIES)} /></Group>
                {d.covers.length === 0 && <Group title="Illustration" text="Sans photo, Veanio dessine un motif de votre métier. Il est propre à votre page."><Button size="sm" variant="secondary" icon={<Dices className="h-4 w-4" />} onClick={() => set({ seed: Math.floor(Math.random() * 2_000_000_000) + 1 }, "haut")}>Un autre dessin</Button></Group>}
              </div>)}
            {tab === "animations" && (
              <div>
                <Group title="À l'ouverture" text="Une seule animation courte, puis la page est prête."><Pick label="Animation d'ouverture" cols="grid-cols-2" value={d.intro} onChange={(intro) => play({ intro })} items={items(INTROS)} /></Group>
                <Group title="Pendant la visite"><Pick label="Mouvement" cols="grid-cols-2" value={d.motion} onChange={(motion) => play({ motion })} items={items(MOTIONS)} />{d.motion === "bandeau" && !["affiche", "devanture", "libre"].includes(d.template) && <p className="text-sm text-ink-muted">Le bandeau s&apos;affiche avec les modèles Affiche, Devanture et Libre.</p>}{(d.motion === "zoom" || d.motion === "parallaxe") && !d.covers.length && <p className="text-sm text-ink-muted">Ajoutez une photo de couverture pour voir cet effet.</p>}</Group>
                <p className="py-4 text-sm text-ink-muted">Si un visiteur a demandé à son téléphone de réduire les animations, elles sont coupées pour lui.</p>
              </div>)}
            {tab === "rubriques" && <SectionsTab d={d} set={set} slug={slug} open={section} setOpen={setSection} filled={(k) => hasContent(k, { page, d })} />}
          </div>
        </div>
      </div>
    </Frame>
  );
}

/** La page telle que les clients la verraient avec ces réglages. */
const dress = (data: Loaded, d: Draft): PublicPageData => ({ ...data.page, branding: { ...data.page.branding, page: d }, profile: { ...data.page.profile, tagline: d.tagline, description: d.description }, team: data.team.filter((m) => m.visible).map((m) => ({ ...m, ...d.team[m.id] })) });

/** En-tête du modèle libre. */
function HeroShapeEditor({ d, set }: { d: Draft; set: (p: Partial<Draft>, show?: string) => void }) {
  const h = d.hero, up = (patch: Partial<typeof h>) => set({ hero: { ...h, ...patch } }, "haut");
  return (
    <Group title="En-tête" text="Le modèle libre se règle pièce par pièce. Les rubriques aussi, dans leur onglet.">
      <p className="text-sm font-medium">Image</p><Pick label="Image" value={h.media} onChange={(media) => up({ media })} items={items(HERO.media)} />
      <p className="text-sm font-medium">Taille du nom</p><Pick label="Taille du nom" value={h.title} onChange={(title) => up({ title })} items={items(HERO.title)} />
      <p className="text-sm font-medium">Place du texte</p><Pick label="Place du texte" value={h.place} onChange={(place) => up({ place })} items={items(HERO.place)} />
      <p className="text-sm font-medium">Hauteur</p><Pick label="Hauteur" value={h.height} onChange={(height) => up({ height })} items={items(HERO.height)} />
      <p className="text-sm font-medium">Fond</p><Pick label="Fond de l'en-tête" cols="grid-cols-4" value={h.tone} onChange={(tone) => up({ tone })} items={items(TONES)} />
      <label className="flex items-center justify-between gap-4 text-sm"><span>Adresse, horaires et téléphone en évidence</span><Toggle checked={h.plaques} label="Adresse, horaires et téléphone en évidence" onChange={(plaques) => up({ plaques })} /></label>
    </Group>
  );
}

const Frame = ({ children }: { children: React.ReactNode }) => <div role="dialog" aria-modal="true" aria-label="Studio de ma page" className="fixed inset-0 z-50 bg-paper text-left">{children}</div>;

/** La vraie page, dans un cadre à la taille d'un téléphone ou d'un ordinateur. */
function Preview({ message, compare, onCompare, onTouch, onReplay }: { message: PreviewMessage; compare: boolean; onCompare?: () => void; onTouch: (key: string) => void; onReplay: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null), box = useRef<HTMLDivElement>(null), last = useRef(message);
  const [device, setDevice] = useState<"phone" | "desktop">("phone");
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [full, setFull] = useState(false);
  last.current = message;
  const post = useCallback(() => frame.current?.contentWindow?.postMessage(last.current, window.location.origin), []);
  useEffect(() => { post(); }, [message, post]);
  useEffect(() => { const on = (e: MessageEvent) => { if (e.origin !== window.location.origin || e.source !== frame.current?.contentWindow) return; if (e.data?.type === "veanio:pret") post(); if (e.data?.type === "veanio:touche") onTouch(String(e.data.key)); }; window.addEventListener("message", on); return () => window.removeEventListener("message", on); }, [post, onTouch]);
  useLayoutEffect(() => { const el = box.current; if (!el) return; const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight })); ro.observe(el); return () => ro.disconnect(); }, []);
  const small = size.w < 640, w = small || device === "phone" ? 390 : 1280;
  // Téléphone : la page occupe toute la largeur. Ordinateur : elle est réduite pour tenir dans l'espace disponible.
  const scale = small ? size.w / 390 : device === "phone" ? Math.min(1, (size.h - 48) / 800) : Math.min(1, (size.w - 48) / 1280);
  const h = small ? size.h / scale : device === "phone" ? 800 : (size.h - 48) / scale;
  return (
    <div className={cx("relative flex flex-col bg-sunken", full ? "fixed inset-0 z-10" : "max-md:h-[44dvh] max-md:shrink-0")}>
      <div className="absolute right-2 top-2 z-10 flex gap-1 rounded-full border border-line bg-surface/95 p-1 shadow-float md:left-1/2 md:right-auto md:-translate-x-1/2">
        {onCompare && <IconButton label="Voir la page en ligne" aria-pressed={compare} className={cx("!h-9 !w-9 !rounded-full", compare && "!bg-ink !text-paper")} onClick={onCompare}><Eye className="h-4 w-4" /></IconButton>}
        <IconButton label="Rejouer l'animation" className="!h-9 !w-9 !rounded-full" onClick={onReplay}><Play className="h-4 w-4" /></IconButton>
        <span className="hidden gap-1 md:flex"><IconButton label="Vue téléphone" aria-pressed={device === "phone"} className={cx("!rounded-full", device === "phone" && "!bg-ink !text-paper")} onClick={() => setDevice("phone")}><Smartphone className="h-4 w-4" /></IconButton><IconButton label="Vue ordinateur" aria-pressed={device === "desktop"} className={cx("!rounded-full", device === "desktop" && "!bg-ink !text-paper")} onClick={() => setDevice("desktop")}><Monitor className="h-4 w-4" /></IconButton></span>
        <IconButton label={full ? "Réduire l'aperçu" : "Aperçu en plein écran"} className="!h-9 !w-9 !rounded-full md:!hidden" onClick={() => setFull(!full)}>{full ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}</IconButton>
      </div>
      {compare && <p role="status" className="absolute bottom-3 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-full bg-ink px-4 py-1.5 text-sm font-medium text-paper">Votre page en ligne</p>}
      <div ref={box} className="relative min-h-0 flex-1 overflow-hidden">
        <div className={cx("absolute left-1/2 overflow-hidden bg-surface", small ? "top-0" : "top-6 rounded-frame border border-line shadow-float")} style={{ width: w * scale, height: h * scale, marginLeft: (-w * scale) / 2 }}>
          <iframe ref={frame} title="Aperçu de votre page" src={withBase("/apercu/")} className="origin-top-left border-0" style={{ width: w, height: h, transform: `scale(${scale})` }} />
        </div>
      </div>
    </div>
  );
}

/** Miniature vivante : le vrai modèle, avec le nom, les photos et les couleurs du professionnel. */
function TemplateCard({ t, on, page, d, onPick }: { t: Template; on: boolean; page: PublicPageData; d: PageDesign; onPick: () => void }) {
  const box = useRef<HTMLSpanElement>(null), [w, setW] = useState(0), [wide, setWide] = useState(false);
  useLayoutEffect(() => { const el = box.current; if (!el) return; const f = () => { setW(el.clientWidth); setWide(window.matchMedia("(min-width: 768px)").matches); }; f(); const ro = new ResizeObserver(f); ro.observe(el); return () => ro.disconnect(); }, []);
  const full = resolveDesign({ ...d, template: t }), { style, th } = pageStyle(full), Hero = HEROES[t], inner = t === "duo" && wide ? 560 : wide ? 1180 : 390, k = w / inner, ratio = 1.28;
  return (
    <button type="button" aria-pressed={on} onClick={onPick} className={cx("block w-full overflow-hidden rounded-card border bg-surface text-left", on ? "border-ink ring-2 ring-ink" : "border-line-strong hover:border-ink/60")}>
      <span ref={box} aria-hidden className="relative block overflow-hidden" style={{ aspectRatio: `1 / ${wide ? 0.72 : ratio}` }}>
        {w > 0 && <span inert className="pp pp-still pointer-events-none absolute left-0 top-0 block origin-top-left" data-corners={d.corners} data-dark={th.dark || undefined} style={{ ...style, width: inner, height: (w * (wide ? 0.72 : ratio)) / k, transform: `scale(${k})`, ["--vh" as string]: `${t === "duo" && wide ? 403 : wide ? 850 : 500}px` }}><Hero page={page} d={full} th={th} covers={coversOf(page, d.covers)} cta={d.cta || "Prendre rendez-vous"} still /></span>}
      </span>
      <span className="block border-t border-line p-2.5"><span className="block text-sm font-semibold">{TEMPLATES[t].label}</span><span className="mt-0.5 block text-xs text-ink-muted">{TEMPLATES[t].text}</span></span>
    </button>
  );
}

function ColorsTab({ d, c, cover, slug, set }: { d: PageDesign; c: Colors; cover?: { id: string }; slug: string; set: (p: Partial<PageDesign>, show?: string) => void }) {
  const toast = useToast();
  const dark = theme(d).dark;
  const [mood, setMood] = useState<Mood>(dark ? "sombre" : "clair");
  const fromPhoto = async (night: boolean) => { try { set({ colors: await colorsFromPhoto(photoUrl(slug, cover!.id, true), night) }, "haut"); } catch { toast("Cette photo ne peut pas être analysée. Choisissez une palette ci-dessous.", "error"); } };
  const own = (brand: string, accent: string, m = mood) => set({ colors: fromBrand(brand, accent, m) });
  return (
    <div>
      <Group title="Tirées de votre photo" text={cover ? "Veanio reprend les teintes de votre couverture." : "Ajoutez d'abord une photo : Veanio en tirera vos couleurs."}>
        {cover && <div className="flex flex-wrap gap-2"><Button size="sm" variant="secondary" icon={<Pipette className="h-4 w-4" />} onClick={() => fromPhoto(false)}>Version claire</Button><Button size="sm" variant="secondary" icon={<Pipette className="h-4 w-4" />} onClick={() => fromPhoto(true)}>Version sombre</Button></div>}
      </Group>
      <Group title="Palettes">
        <div role="radiogroup" aria-label="Palettes" className="grid grid-cols-3 gap-2">{Object.entries(PALETTES).map(([key, p]) => { const on = !d.colors && d.palette === key; return (
          <button key={key} type="button" role="radio" aria-checked={on} onClick={() => set({ palette: key, colors: null })} className={cx("overflow-hidden rounded-control border text-left", on ? "border-ink ring-2 ring-ink" : "border-line-strong hover:border-ink/60")}>
            <span aria-hidden className="flex h-14 items-end gap-1 p-2" style={{ background: p.bg }}><span className="mr-auto text-lg font-semibold leading-none" style={{ color: p.ink }}>Aa</span><span className="h-6 w-6 rounded-full" style={{ background: p.brand }} /><span className="h-4 w-4 rounded-full" style={{ background: p.accent }} /></span>
            <span className="block border-t border-line bg-surface px-2 py-1.5 text-xs font-medium">{p.label}</span>
          </button>); })}</div>
      </Group>
      <Group title="Vos couleurs" text="Partez de la couleur de votre enseigne. Veanio ajuste le reste pour que tout reste lisible.">
        <div className="grid grid-cols-2 gap-3"><Field label="Principale"><Input type="color" className="h-11 p-1" value={c.brand} onChange={(e) => own(e.target.value, c.accent)} /></Field><Field label="Accent"><Input type="color" className="h-11 p-1" value={c.accent} onChange={(e) => (d.colors ? set({ colors: { ...d.colors, accent: e.target.value } }) : own(c.brand, e.target.value))} /></Field></div>
        <Pick label="Ambiance" value={mood} onChange={(m) => { setMood(m); own(c.brand, c.accent, m); }} items={[{ value: "clair", label: "Clair" }, { value: "teinte", label: "Teinté" }, { value: "sombre", label: "Sombre" }]} />
      </Group>
    </div>
  );
}
