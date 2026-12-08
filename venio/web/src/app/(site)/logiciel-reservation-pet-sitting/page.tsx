import { MetierLanding, metierMetadata } from "@/components/site/MetierLanding";
import { metierBySlug } from "@/content/metiers";

const m = metierBySlug("logiciel-reservation-pet-sitting")!;
export const metadata = metierMetadata(m);

export default function Page() {
  return <MetierLanding m={m} />;
}
