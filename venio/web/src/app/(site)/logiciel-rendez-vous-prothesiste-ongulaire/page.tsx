import { MetierLanding, metierMetadata } from "@/components/site/MetierLanding";
import { metierBySlug } from "@/content/metiers";

const m = metierBySlug("logiciel-rendez-vous-prothesiste-ongulaire")!;
export const metadata = metierMetadata(m);

export default function Page() {
  return <MetierLanding m={m} />;
}
