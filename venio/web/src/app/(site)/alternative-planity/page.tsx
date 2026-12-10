import { ComparisonLanding, comparatifMetadata } from "@/components/site/ComparisonLanding";
import { comparatifBySlug } from "@/content/comparatifs";

const c = comparatifBySlug("alternative-planity")!;
export const metadata = comparatifMetadata(c);

export default function Page() {
  return <ComparisonLanding c={c} />;
}
