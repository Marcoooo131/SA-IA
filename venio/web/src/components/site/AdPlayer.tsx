"use client";
import { useRef, useState } from "react";
import { cx } from "@/components/ui";

const ADS = [
  { key: "presentation", label: "Présentation complète (3 min 40)" },
  { key: "artisan", label: "Artisans" },
  { key: "coiffure", label: "Coiffeurs" },
  { key: "ongles", label: "Prothésistes ongulaires" },
] as const;

const src = (key: string) => (key === "presentation" ? "presentation-veanio" : `pub-${key}`);

/** Les films publicitaires Veanio, chargés seulement au clic sur lecture (preload="none"). */
export function AdPlayer() {
  const [ad, setAd] = useState<(typeof ADS)[number]["key"]>("presentation");
  const video = useRef<HTMLVideoElement>(null);
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Choisir le film" className="flex flex-wrap gap-2">
        {ADS.map((a) => (
          <button key={a.key} role="tab" type="button" aria-selected={ad === a.key}
            onClick={() => { setAd(a.key); requestAnimationFrame(() => video.current?.load()); }}
            className={cx("rounded-full px-4 py-2 text-sm font-medium transition-colors", ad === a.key ? "bg-signal text-ink" : "bg-white/10 text-white hover:bg-white/20")}>
            {a.label}
          </button>
        ))}
      </div>
      <div className="overflow-hidden rounded-frame border border-white/15 bg-black shadow-float">
        <video ref={video} key={ad} controls preload="none" playsInline poster={`${base}/video/${src(ad)}.jpg`} className="aspect-video w-full"
          aria-label={ad === "presentation" ? "Présentation complète de Veanio" : `Film Veanio pour les ${ADS.find((a) => a.key === ad)!.label.toLowerCase()}`}>
          <source src={`${base}/video/${src(ad)}.mp4`} type="video/mp4" />
        </video>
      </div>
    </div>
  );
}
