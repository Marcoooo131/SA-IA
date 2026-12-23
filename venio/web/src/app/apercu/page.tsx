import type { Metadata } from "next";
import { PagePreview } from "@/components/page/PagePreview";

// Aperçu affiché dans le studio (cadre interne). Rien n'y est enregistré ni réservé.
export const metadata: Metadata = { title: "Aperçu de la page", robots: { index: false, follow: false } };

export default function PreviewPage() { return <PagePreview />; }
