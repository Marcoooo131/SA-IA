"use client";
// Aperçu en direct : le studio envoie la page modifiée, elle s'affiche telle que le client la verra.
import { useEffect, useRef, useState } from "react";
import { PublicPage } from "@/components/PublicPage";
import { Price, PromoTag } from "@/components/Price";
import { durationLabel } from "@/lib/format";
import type { PublicPageData } from "@/lib/public";

export type PreviewMessage = { type: "veanio:page"; page: PublicPageData; replay?: number; show?: string; at?: number };

export function PagePreview() {
  const [m, setM] = useState<PreviewMessage | null>(null);
  const shown = useRef(0);
  useEffect(() => {
    const on = (e: MessageEvent) => { if (e.origin === window.location.origin && e.data?.type === "veanio:page") setM(e.data as PreviewMessage); };
    window.addEventListener("message", on);
    window.parent?.postMessage({ type: "veanio:pret" }, window.location.origin);
    // Aperçu : les liens ne quittent pas la page.
    // Un appui dit au studio quelle partie régler.
    const stay = (e: MouseEvent) => {
      const el = e.target as HTMLElement, a = el.closest?.("a"); if (a && !a.getAttribute("href")?.startsWith("#")) e.preventDefault();
      const key = el.closest?.("#reserver") ? "reservation" : el.closest?.<HTMLElement>("[data-sec]")?.dataset.sec ?? (el.closest?.(".pp-hero") && !a ? "haut" : "");
      if (key && e.isTrusted) window.parent?.postMessage({ type: "veanio:touche", key }, window.location.origin);
    };
    document.addEventListener("click", stay, true);
    return () => { window.removeEventListener("message", on); document.removeEventListener("click", stay, true); };
  }, []);
  // Rubrique en cours de réglage : on l'amène à l'écran.
  useEffect(() => {
    if (!m?.show || !m.at || m.at === shown.current) return;
    shown.current = m.at;
    const el = m.show === "haut" ? document.body : m.show === "reservation" ? document.getElementById("reserver") : document.querySelector(`[data-sec="${m.show}"]`);
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [m]);
  if (!m) return <div className="min-h-dvh bg-sunken" />;
  return <div className="pp-reglable"><PublicPage key={m.replay ?? 0} page={m.page} booking={<FakeBooking page={m.page} />} /></div>;
}

function FakeBooking({ page }: { page: PublicPageData }) {
  return (
    <div>
      <h2>Quelle prestation souhaitez-vous ?</h2>
      <ul className="mt-5 space-y-2">{page.services.slice(0, 4).map((s, i) => (
        <li key={s.key} className={`flex items-center justify-between gap-3 rounded-card border bg-surface px-4 py-3 ${i === 0 ? "border-[var(--brand)] ring-1 ring-[var(--brand)]" : "border-line"}`}><span><span className="block font-medium">{s.name}<PromoTag promo={s.promo} /></span><span className="text-sm text-ink-muted">{durationLabel(s.duration_min)}</span></span><span className="font-semibold"><Price s={s} /></span></li>))}</ul>
      <p className="mt-4 text-xs text-ink-muted">Aperçu : vos clients réservent ici, étape par étape.</p>
    </div>
  );
}
