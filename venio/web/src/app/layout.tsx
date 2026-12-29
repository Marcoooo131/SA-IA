import type { Metadata, Viewport } from "next";
// Polices auto-hébergées (fichiers servis par notre site, aucun appel à un serveur tiers).
import "@fontsource-variable/inter";
import "@fontsource-variable/fraunces/opsz.css";
import "@fontsource/jetbrains-mono/400.css";
import "./globals.css";
import "./motion.css";
import { ServiceWorker } from "@/components/ServiceWorker";
import { DEMO } from "@/lib/routes";
import { SITE, SITE_DESCRIPTION, SITE_NAME } from "@/lib/site";

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { default: "Veanio, site officiel | Prise de rendez-vous en ligne", template: "%s · Veanio" },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  alternates: { canonical: "./" },
  // La démonstration publiée sur GitHub Pages est une copie du site : elle ne doit pas concurrencer veanio.fr dans Google.
  ...(DEMO ? { robots: { index: false, follow: false } } : {}),
  openGraph: {
    type: "website", locale: "fr_FR", siteName: SITE_NAME, url: "./",
    title: "Veanio — Le secrétariat de vos rendez-vous, sans secrétaire",
    description: SITE_DESCRIPTION,
    images: [{ url: "/og.jpg", width: 1200, height: 630, alt: "Veanio, la prise de rendez-vous en ligne pour les indépendants" }],
  },
  twitter: { card: "summary_large_image", title: "Veanio — Le secrétariat de vos rendez-vous", description: SITE_DESCRIPTION, images: ["/og.jpg"] },
  formatDetection: { telephone: false },
  appleWebApp: { capable: true, title: "Veanio", statusBarStyle: "default" },
  icons: { apple: "/icons/apple-touch-icon.png" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#14213d" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" suppressHydrationWarning>
      <body className="min-h-dvh">
        {/* Avant le premier affichage : mouvement réduit choisi dans Mon profil, page ouverte dans l'application. */}
        <script dangerouslySetInnerHTML={{ __html: "try{var d=document.documentElement;if(localStorage.getItem('veanio-mouvement')==='reduit')d.dataset.motion='reduced';if(/VeanioApp/.test(navigator.userAgent))d.dataset.app='1';if(/VeanioVoix/.test(navigator.userAgent))d.dataset.voix='1'}catch(e){}" }} />
        {DEMO && (
          <div role="note" className="border-b border-signal/40 bg-signal-soft px-4 py-2 text-center text-sm font-medium text-ink">
            Démonstration : données fictives conservées dans ce navigateur, aucun email ni SMS envoyé,
            seul cet appareil peut réserver.
          </div>
        )}
        {children}
        {!DEMO && <ServiceWorker />}
      </body>
    </html>
  );
}
