import { ReferralPanel } from "@/components/ReferralPanel";

export default function ReferralPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Parrainage</h1>
        <p className="mt-1 text-sm text-ink-muted">Un mois offert pour chaque professionnel qui s&apos;abonne grâce à vous.</p>
      </div>
      <ReferralPanel />
    </div>
  );
}
