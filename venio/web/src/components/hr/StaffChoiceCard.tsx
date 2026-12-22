"use client";
// Choix de l'employé par le client dans le formulaire de réservation (réglage partagé par Employés et Parcours).
import { Card, CardHeader, cx, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import type { StaffChoice } from "@/lib/hr";

const OPTIONS: { value: StaffChoice; title: string; text: string }[] = [
  { value: "off", title: "Ne pas proposer", text: "Veanio attribue le rendez-vous à une personne libre." },
  { value: "optional", title: "Laisser le choix", text: "Le client choisit quelqu'un, ou « Peu importe »." },
  { value: "required", title: "Choix obligatoire", text: "Le client choisit d'abord la personne, puis l'horaire." },
];

export function StaffChoiceCard({ value, onChange, children }: { value: StaffChoice; onChange: (v: StaffChoice) => void; children?: React.ReactNode }) {
  const toast = useToast();
  const pick = async (v: StaffChoice) => {
    const before = value;
    onChange(v);
    try { await api("/hr/settings", { method: "PUT", body: { staff_choice: v } }); toast(v === "off" ? "Le choix n'est plus proposé aux clients." : "Vos clients peuvent choisir la personne."); }
    catch (e) { onChange(before); toast(errorMessage(e), "error"); }
  };
  return (
    <Card>
      <CardHeader title="Le client choisit avec qui" description="Dans votre formulaire de réservation, juste avant les horaires. Seules les personnes qui font la prestation demandée sont proposées." />
      <div role="radiogroup" aria-label="Choix de la personne par le client" className="grid gap-2 md:grid-cols-3">
        {OPTIONS.map((o) => (
          <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => pick(o.value)}
            className={cx("rounded-control border p-3.5 text-left text-sm", value === o.value ? "border-ink ring-1 ring-ink" : "border-line-strong hover:border-ink/50")}>
            <span className="block font-medium">{o.title}</span><span className="mt-0.5 block text-ink-muted">{o.text}</span>
          </button>
        ))}
      </div>
      {children}
    </Card>
  );
}
