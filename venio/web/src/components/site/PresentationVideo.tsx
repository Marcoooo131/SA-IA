/** Vidéo de présentation complète de Veanio (3 min 40), chargée seulement au clic sur lecture. */
export function PresentationVideo() {
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  return (
    <section aria-labelledby="video-presentation" className="mt-16">
      <h2 id="video-presentation" className="t-h2">Préférez la vidéo ? Toutes les fonctionnalités en 3 minutes.</h2>
      <div className="mt-6 overflow-hidden rounded-frame bg-ink">
        <video controls preload="none" playsInline poster={`${base}/video/presentation-veanio.jpg`} className="aspect-video w-full" aria-label="Présentation complète de Veanio">
          <source src={`${base}/video/presentation-veanio.mp4`} type="video/mp4" />
        </video>
      </div>
    </section>
  );
}
