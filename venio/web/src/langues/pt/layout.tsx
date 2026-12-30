// Fichier généré à partir de src/langues/pt/layout.tsx : ne pas modifier la copie dans app/pt.
import type { Metadata } from "next";
import { SITE } from "@/lib/site";

const DESCRIPTION = "O Veanio trata das suas marcações: SMS depois de uma chamada perdida, marcação online, agenda e lembretes. 39 € por mês, teste gratuito de 14 dias.";
export const metadata: Metadata = {
  title: { default: "Veanio Portugal | Marcações online", template: "%s · Veanio" },
  description: DESCRIPTION,
  openGraph: {
    type: "website", locale: "pt_PT", siteName: "Veanio", url: "./", title: "Veanio — O secretariado das suas marcações", description: DESCRIPTION,
    images: [{ url: `${SITE}/og-pt.jpg`, width: 1200, height: 630, alt: "Veanio, marcações online para independentes" }],
  },
  twitter: { card: "summary_large_image", title: "Veanio — O secretariado das suas marcações", description: DESCRIPTION, images: [`${SITE}/og-pt.jpg`] },
};

export default function PortugueseLayout({ children }: { children: React.ReactNode }) {
  return (
    <div lang="pt-PT" className="contents">
      {/* La mise en page racine annonce le français : la langue du document est corrigée avant le premier affichage. */}
      <script dangerouslySetInnerHTML={{ __html: "document.documentElement.lang='pt-PT'" }} />
      {children}
    </div>
  );
}
