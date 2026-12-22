import type { ReactNode } from "react";
import { cx } from "./cx";

/**
 * Symbole « le fil » : un signal (point orange) relié par une ligne continue à un rendez-vous (anneau).
 * Une seule épaisseur de trait, aucune couleur en dehors de ink et signal.
 */
export function LogoMark({ className, animated, inverted }: { className?: string; animated?: boolean; inverted?: boolean }) {
  const ink = inverted ? "#ffffff" : "var(--color-ink)";
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={cx("h-7 w-7 shrink-0", className)} fill="none">
      <path d="M6.5 23.5C13.5 23.5 12 10 19.6 10" stroke={ink} strokeWidth="2.4" strokeLinecap="round" pathLength={1}
        className={animated ? "draw-thread" : undefined} />
      <circle cx="24.1" cy="10" r="4.5" stroke={ink} strokeWidth="2.4" />
      <circle cx="6.5" cy="23.5" r="3" fill="var(--color-signal)" />
    </svg>
  );
}

export function Logo({ className, inverted, animated }: { className?: string; inverted?: boolean; animated?: boolean }) {
  return (
    <span className={cx("inline-flex items-center gap-[0.4em]", inverted ? "text-white" : "text-ink", className)}>
      <LogoMark inverted={inverted} animated={animated} className="h-[1.45em] w-[1.45em]" />
      {/* Le nom est tracé en vectoriel : même dessin partout, sans charger de police pour six lettres. */}
      <svg viewBox="0 -10 313 100" role="img" aria-label="Veanio" className="h-[1.35em] w-auto" fill="currentColor"><path d="M48.6 7.2Q48.6 6.2 49.3 5.6Q50.1 5 51.5 5H67.5Q69 5 69.7 5.6Q70.4 6.1 70.4 7.2Q70.4 7.9 69.9 8.4Q69.5 8.9 68.3 9.4L66.5 10.1Q64.9 10.7 63.8 12.1Q62.8 13.5 61.8 16.5L45.3 65.3Q44.8 67 44.5 68.1Q44.3 69.2 44.3 70.3V72.7Q44.3 73.8 43.6 74.4Q43 75 41.9 75H29.6Q28.5 75 27.9 74.4Q27.2 73.8 27.2 72.6V70.2Q27.2 69.4 27 68.5Q26.7 67.5 26.3 66.3L8 13.4Q7.5 11.9 6.9 11.3Q6.3 10.6 5.2 10.1L3.2 9.5Q1.4 8.8 1.4 7.2Q1.4 6.2 2.1 5.6Q2.9 5 4.4 5H28.3Q29.8 5 30.5 5.6Q31.2 6.2 31.2 7.2Q31.2 8 30.7 8.5Q30.2 9 29.1 9.4L25.8 10.1Q24.6 10.5 24.3 11.4Q24 12.4 24.7 14.4L42.5 66.5L38 70.1L56.2 16.1Q57 13.7 56.5 12.3Q56 10.9 53.5 10L50.7 9.4Q49.7 9 49.2 8.5Q48.6 8.1 48.6 7.2ZM112.5 45.6Q112.5 48.2 111 49.6Q109.6 50.9 106.8 50.9H75.6V47.3H96Q98.5 47.3 98.5 45Q98.5 38.3 96.1 34.8Q93.7 31.4 89.7 31.4Q86.6 31.4 84.2 33.3Q81.8 35.2 80.5 38.7Q79.1 42.3 79.1 47.3Q79.1 57 83.7 61.9Q88.2 66.8 95.7 66.8Q100.2 66.8 103.5 64.9Q106.8 63.1 108.6 59.8Q109.5 58.8 110 58.5Q110.5 58.2 111 58.2Q111.7 58.2 112.1 58.8Q112.4 59.5 112.4 60.5Q112.2 64.8 109.4 68.4Q106.7 71.9 101.9 74.1Q97.2 76.2 91.1 76.2Q83.9 76.2 78.4 73.3Q72.8 70.3 69.7 65Q66.5 59.6 66.5 52.5Q66.5 44.9 69.5 39.1Q72.5 33.3 78.1 30Q83.8 26.7 91.5 26.7Q98.1 26.7 102.8 29.1Q107.5 31.5 110 35.8Q112.5 40.1 112.5 45.6ZM147.3 68.7V67.7L146.4 67.6V37.6Q146.4 34.1 144.6 32.1Q142.9 30.2 139.6 30.2Q136.7 30.2 135.1 31.5Q133.5 32.8 133.5 34.6V39Q133.5 42 131.5 43.6Q129.5 45.3 125.9 45.3Q122.9 45.3 121.3 43.8Q119.7 42.3 119.7 39.8Q119.7 36.7 122.3 33.7Q124.8 30.7 129.8 28.7Q134.8 26.7 142.2 26.7Q151.3 26.7 155.8 30.4Q160.2 34.2 160.2 40.5V66.5Q160.2 67.9 160.8 68.6Q161.4 69.3 162.4 69.3Q163.5 69.3 164.1 68.8Q164.6 68.3 165 67.7Q165.3 67.4 165.6 67.1Q165.8 66.9 166.3 66.9Q166.8 66.9 167.1 67.4Q167.4 67.8 167.4 68.5Q167.4 70.1 166.2 71.9Q165.1 73.7 162.8 75Q160.5 76.2 157 76.2Q152.6 76.2 149.9 74.2Q147.3 72.2 147.3 68.7ZM117.6 64.6Q117.6 58.4 123.1 54.6Q128.6 50.8 138.6 50.8Q141.9 50.8 144.4 51.3Q147 51.9 148.9 52.8L147.9 55.8Q146.1 55.1 144.4 54.6Q142.6 54.1 140.5 54.1Q136.4 54.1 134.1 56.3Q131.8 58.4 131.8 62.2Q131.8 66 133.8 68Q135.8 70.1 138.9 70.1Q141.6 70.1 144 68.8Q146.5 67.6 148.2 65.4L149.2 68.2Q146.5 72 141.9 74.1Q137.3 76.2 132.2 76.2Q125.7 76.2 121.6 73Q117.6 69.8 117.6 64.6ZM189.7 30V67.3Q189.7 68.8 190.1 69.5Q190.5 70.2 191.4 70.5L193.3 71Q194.8 71.6 194.8 72.9Q194.8 75 192.2 75H172.8Q171.5 75 170.8 74.5Q170.2 73.9 170.2 73Q170.2 72.3 170.6 71.8Q171.1 71.3 172 71L174 70.5Q174.9 70.2 175.3 69.5Q175.7 68.8 175.7 67.3V38.2Q175.7 37 175.4 36.4Q175 35.9 174.1 35.8L171.5 35.6Q170.6 35.4 170.2 34.9Q169.8 34.5 169.8 33.8Q169.8 33.1 170.3 32.6Q170.8 32.1 172 31.6L181.6 28.2Q183.4 27.5 184.5 27.2Q185.7 26.9 186.6 26.9Q188.1 26.9 188.9 27.8Q189.7 28.6 189.7 30ZM188.2 41 186 38.8 187.9 37Q194.1 31.5 198.6 29.1Q203 26.7 207 26.7Q213.1 26.7 216.5 30.7Q219.9 34.8 220.6 41.6L223.4 67.1Q223.6 68.7 224 69.5Q224.4 70.2 225.3 70.5L227.1 71Q228 71.3 228.4 71.8Q228.9 72.3 228.9 73Q228.9 73.9 228.3 74.5Q227.6 75 226.3 75H206.7Q204.1 75 204.1 72.9Q204.1 71.6 205.6 71L207.5 70.5Q208.5 70.2 209 69.4Q209.5 68.7 209.3 67.1L206.7 43.6Q206.2 39.3 204.5 37.1Q202.8 34.9 199.4 34.9Q197.3 34.9 195 36Q192.7 37.1 190.2 39.3ZM250.4 30V67.3Q250.4 68.8 250.8 69.5Q251.3 70.2 252.1 70.5L254.1 71Q255 71.3 255.4 71.8Q255.9 72.3 255.9 73Q255.9 73.9 255.2 74.5Q254.6 75 253.2 75H233.5Q232.2 75 231.6 74.5Q230.9 73.9 230.9 73Q230.9 72.3 231.4 71.8Q231.8 71.3 232.7 71L234.7 70.5Q235.6 70.2 236 69.5Q236.4 68.8 236.4 67.3V38.2Q236.4 37 236.1 36.4Q235.7 35.9 234.9 35.8L232.2 35.6Q231.3 35.4 230.9 34.9Q230.6 34.5 230.6 33.8Q230.6 33.1 231 32.6Q231.5 32.1 232.8 31.6L242.4 28.2Q244.2 27.5 245.3 27.2Q246.4 26.9 247.2 26.9Q248.8 26.9 249.6 27.8Q250.4 28.6 250.4 30ZM242.4 19.3Q238.4 19.3 236 17.3Q233.6 15.2 233.6 11.9Q233.6 8.5 236 6.5Q238.4 4.5 242.4 4.5Q246.4 4.5 248.8 6.5Q251.2 8.5 251.2 11.9Q251.2 15.2 248.8 17.3Q246.4 19.3 242.4 19.3ZM285.7 26.7Q293.3 26.7 299.1 29.8Q304.9 33 308.2 38.6Q311.4 44.2 311.4 51.6Q311.4 58.6 308.1 64.2Q304.7 69.8 298.8 73Q292.9 76.2 285.1 76.2Q277.5 76.2 271.7 73.1Q265.9 69.9 262.6 64.3Q259.4 58.7 259.4 51.4Q259.4 44.2 262.7 38.7Q266.1 33.1 272 29.9Q277.9 26.7 285.7 26.7ZM289.1 71.2Q292.5 70.7 294.6 68.1Q296.7 65.5 297.2 60.9Q297.8 56.2 296.6 49.7Q295.5 43.3 293.3 39Q291.1 34.8 288.2 33Q285.2 31.1 281.7 31.7Q278.3 32.2 276.2 34.8Q274.1 37.4 273.6 42Q273.1 46.7 274.2 53.2Q275.3 59.6 277.5 63.9Q279.7 68.1 282.7 69.9Q285.6 71.8 289.1 71.2Z" /></svg>
    </span>
  );
}

/**
 * Progression d'un parcours sous forme de fil : les étapes franchies sont reliées par une ligne pleine.
 * Utilise la couleur de l'entreprise (--brand) sur les pages de réservation.
 */
export function ThreadProgress({ value, label = "Progression" }: { value: number; label?: string }) {
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="relative h-3">
      <span aria-hidden className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-line-strong" />
      <span aria-hidden className="absolute left-0 top-1/2 h-0.5 -translate-y-1/2 rounded-full bg-[var(--brand)] transition-[width] duration-500 ease-out-soft motion-reduce:transition-none" style={{ width: `${pct}%` }} />
      <span aria-hidden className="absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[var(--brand)] bg-surface transition-[left] duration-500 ease-out-soft motion-reduce:transition-none" style={{ left: `${pct}%` }} />
    </div>
  );
}

/** Cadre de téléphone pour présenter une vraie page du produit (vitrine, démonstration). */
export function PhoneFrame({ children, className, label, size = "md" }: { children: ReactNode; className?: string; label?: string; size?: "sm" | "md" }) {
  const sm = size === "sm";
  return (
    <figure className={cx("mx-auto rounded-[2.2rem] border border-ink/15 bg-ink shadow-float", sm ? "w-[210px] p-2" : "w-[300px] p-2.5", className)}>
      <div className={cx("relative overflow-hidden bg-paper", sm ? "h-[420px] rounded-[1.6rem]" : "h-[560px] rounded-[1.7rem]")}>
        <span aria-hidden className={cx("absolute left-1/2 z-10 -translate-x-1/2 rounded-full bg-ink", sm ? "top-1.5 h-4 w-14" : "top-2 h-5 w-20")} />
        <div className={cx("h-full overflow-y-auto", sm ? "pt-7" : "pt-9")} tabIndex={0} role="region" aria-label={label ?? "Aperçu sur téléphone"}>{children}</div>
      </div>
      {label && <figcaption className="sr-only">{label}</figcaption>}
    </figure>
  );
}

/** Cadre de navigateur pour les captures de l'espace entreprise. */
export function BrowserFrame({ children, url, className }: { children: ReactNode; url?: string; className?: string }) {
  return (
    <figure className={cx("overflow-hidden rounded-frame border border-line bg-surface shadow-float", className)}>
      <div className="flex items-center gap-3 border-b border-line bg-sunken/60 px-4 py-2.5">
        <span aria-hidden className="flex gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-line-strong" /><i className="h-2.5 w-2.5 rounded-full bg-line-strong" /><i className="h-2.5 w-2.5 rounded-full bg-line-strong" /></span>
        {url && <span className="truncate rounded-control bg-surface px-3 py-1 font-mono text-xs text-ink-muted">{url}</span>}
      </div>
      <div>{children}</div>
    </figure>
  );
}

/** Bulle de SMS (aperçu d'un modèle, démonstration). */
export function SmsBubble({ sender, children, time }: { sender: string; children: ReactNode; time?: string }) {
  return (
    <div className="space-y-1">
      <p className="text-center text-[11px] font-medium text-ink-subtle">{sender}{time && ` · ${time}`}</p>
      <p className="max-w-[85%] rounded-2xl rounded-bl-md bg-sunken px-3.5 py-2.5 text-sm leading-snug text-ink">{children}</p>
    </div>
  );
}
