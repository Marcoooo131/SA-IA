import type { NextConfig } from "next";

// Deux modes de construction :
// - normal : interface servie par Next.js, API servie sous le même domaine (/api → VENIO_API_URL) ;
// - démonstration (NEXT_PUBLIC_VENIO_DEMO=1) : site 100 % statique pour GitHub Pages, API simulée
//   dans le navigateur (src/lib/demo). Les fichiers page.server.tsx / page.demo.tsx sont propres à chaque mode.
const DEMO = process.env.NEXT_PUBLIC_VENIO_DEMO === "1";
// Politique de sécurité du contenu : tout est servi par notre domaine (polices auto-hébergées, aucune ressource tierce).
// Les scripts en ligne restent permis pour l'amorçage de Next.js ; les images https:// externes (logo d'une entreprise) aussi.
// « wasm-unsafe-eval » : lecture des captures d'écran dans le navigateur (WebAssembly), sans autoriser eval.
// Seule exception : le stockage privé des vidéos à publier (back-office), déposées et relues par adresses signées.
const STORAGE = (process.env.VENIO_SUPABASE_URL ?? "https://ycmtyvcftzmnsezueykf.supabase.co").replace(/\/$/, "");
const CSP = [
  "default-src 'self'", "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'", "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:", `media-src 'self' blob: ${STORAGE}`, "font-src 'self' data:", `connect-src 'self' ${STORAGE}`,
  "frame-src 'self'", "frame-ancestors 'self'", "object-src 'none'", "base-uri 'self'",
  "form-action 'self' https://checkout.stripe.com https://billing.stripe.com",
].join("; ");
const API_URL = process.env.VENIO_API_URL ?? "http://127.0.0.1:8000";

const config: NextConfig = DEMO
  ? {
      output: "export",
      basePath: process.env.NEXT_PUBLIC_BASE_PATH ?? "",
      trailingSlash: true,
      pageExtensions: ["demo.tsx", "tsx", "ts"],
      images: { unoptimized: true },
    }
  : {
      pageExtensions: ["server.tsx", "tsx", "ts"],
      outputFileTracingRoot: __dirname,
      // Image Docker autonome ; Netlify utilise son propre adaptateur.
      ...(process.env.NEXT_STANDALONE === "1" ? { output: "standalone" as const } : {}),
      async rewrites() {
        return [{ source: "/api/:path*", destination: `${API_URL}/api/:path*` }];
      },
      async redirects() {
        return [
          // Deux guides sur le même sujet se concurrençaient dans Google : ils n'en font plus qu'un.
          { source: "/ressources/bouton-reserver-fiche-google", destination: "/ressources/fiche-google-lien-de-reservation", permanent: true },
        ];
      },
      async headers() {
        return [{
          // Images et vidéos du site : gardées une journée par le navigateur, puis rafraîchies en arrière-plan.
          source: "/:dir(captures|guide|video|icons)/:file+",
          headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
        }, {
          source: "/:path*",
          headers: [
            { key: "X-Content-Type-Options", value: "nosniff" },
            { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
            { key: "Permissions-Policy", value: "camera=(self), geolocation=(), microphone=(self), payment=(), usb=(), interest-cohort=()" },
            { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
            { key: "X-Frame-Options", value: "SAMEORIGIN" },
            { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
            { key: "Content-Security-Policy", value: CSP },
          ],
        }];
      },
    };

export default config;
