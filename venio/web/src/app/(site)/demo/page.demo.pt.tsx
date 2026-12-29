import { DayPlay } from "@/components/site/DayPlay";
import { PageHero } from "@/components/site/SiteChrome";

export default function DemoPage() {
  return <><PageHero eyebrow="Demonstração" title="Jogue um dia com o Veanio." /><div className="mx-auto max-w-6xl px-5 pb-16"><DayPlay /></div></>;
}
