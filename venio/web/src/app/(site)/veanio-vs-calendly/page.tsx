import { ComparisonLanding, comparatifMetadata } from "@/components/site/ComparisonLanding";
import { comparatifBySlug } from "@/content/comparatifs";

const c = comparatifBySlug("veanio-vs-calendly")!;
export const metadata = comparatifMetadata(c);

export default function Page() {
  return <ComparisonLanding c={c} />;
}
