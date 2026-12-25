"use client";
// Back-office : fiche Google des clients. Où en est Veanio avec Google, textes prêts pour les demandes,
// et clients dont la fiche est assez complète pour le programme partenaire.
import { Check, Copy, ExternalLink } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { PageTitle } from "@/components/crm/CrmShell";
import { Alert, Badge, Button, Card, CardHeader, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { VERTICALS } from "@/lib/crm";
import { PageSkeleton } from "@/components/motion";

type Merchant = { id: string; name: string; vertical: string; city: string | null; connected: boolean; published_at: string | null; google_bookings: number; missing: string[] };
type Data = { migration: boolean; configured: boolean; open: boolean; redirect_uri: string; merchants: Merchant[] };

const ABOUT = "Veanio (https://veanio.fr) is a French online booking platform for local businesses: hair salons, nail salons, garages, home services, childcare and pet care. Each business has its own public booking page (https://veanio.fr/r/<business>) where customers choose a service, pick a real-time slot and get an instant confirmation, without creating an account.";
const API_REQUEST = `${ABOUT}

We request Basic API Access to the Business Profile APIs for one feature: letting a business owner add their own Veanio booking link to their own Business Profile.

How it works: the owner signs in with Google (OAuth, scope business.manage), sees the list of locations they manage, chooses one, and clicks "Publier". We then create one APPOINTMENT place action link pointing to their own booking page.

APIs used: My Business Business Information API (accounts.locations.list, read only) and My Business Place Actions API (placeActionLinks list, create, patch, delete).

We never modify any other field of the profile, reviews or photos. The owner can remove the link or disconnect at any time; the authorization is then revoked and deleted. Refresh tokens are encrypted at rest.`;
const PARTNER = `${ABOUT}

We would like to join the Appointments Redirect integration for our merchants in France (supported country: FR).

- Deep links: one dedicated landing page per merchant, no login required, services bookable by the general public.
- Data available for the Entity, Action and Services feeds: business name, address, phone, page URL, service names, prices in EUR and durations.
- Direct relationship: each merchant subscribes to Veanio directly and accepts our terms.
- Vertical priority: Beauty (hair, nails, barbers), then Vehicle, Home services, Care and Pet.
- We can upload full daily feeds by SFTP and implement conversion tracking (rwg_token) once the partner account is open.`;

function CopyText({ label, text }: { label: string; text: string }) {
  const toast = useToast();
  const copy = async () => { try { await navigator.clipboard.writeText(text); toast("Copié."); } catch { toast("Copie impossible.", "error"); } };
  return (
    <details className="rounded-control border border-line">
      <summary className="cursor-pointer px-3 py-2.5 text-sm font-medium">{label}</summary>
      <div className="space-y-3 border-t border-line p-3">
        <p className="whitespace-pre-line text-sm text-ink-muted">{text}</p>
        <Button size="sm" variant="secondary" icon={<Copy className="h-4 w-4" />} onClick={copy}>Copier</Button>
      </div>
    </details>
  );
}
const Out = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium underline">{children}<ExternalLink aria-hidden className="h-3.5 w-3.5" /></a>
);
const Steps = ({ items }: { items: React.ReactNode[] }) => (
  <ol className="list-decimal space-y-2 pl-5 text-sm marker:text-ink-muted">{items.map((x, i) => <li key={i} className="pl-1">{x}</li>)}</ol>
);

export default function GooglePage() {
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { api<Data>("/crm/google").then(setD).catch((e) => setError(errorMessage(e))); }, []);
  if (error) return <Alert>{error}</Alert>;
  if (!d) return <PageSkeleton />;
  const ready = d.merchants.filter((m) => m.missing.length === 0).length;

  return (
    <div className="space-y-6">
      <PageTitle title="Fiches Google" sub="Le bouton de rendez-vous sur la fiche Google de vos clients : ce qui marche déjà, et ce que Google doit encore accepter." />
      {!d.migration && <Alert kind="warning">La mise à jour 0034 de la base n&apos;est pas encore passée : exécutez-la dans Supabase.</Alert>}

      <Card>
        <CardHeader title="1. Bouton guidé" description="« Ajouter à ma fiche Google », dans Ma page › Partager. Aucun accord de Google nécessaire." action={<Badge tone="good">En service</Badge>} />
      </Card>

      <Card className="space-y-4">
        <CardHeader title="2. Bouton « Publier sur ma fiche Google »" description="Le client choisit sa fiche, Veanio y place le lien."
          action={<Badge tone={d.configured && d.open ? "good" : d.configured ? "info" : "warning"}>{d.configured && d.open ? "Ouvert à tous" : d.configured ? "Équipe seulement" : "Accord Google à demander"}</Badge>} />
        <Steps items={[
          <>Il faut une fiche Google <strong>validée depuis plus de 60 jours</strong>, avec un site web : la vôtre ou celle d&apos;un client que vous gérez.</>,
          <>Créez un projet « Veanio » dans <Out href="https://console.cloud.google.com/projectcreate">Google Cloud</Out> et notez son <strong>numéro</strong>.</>,
          <>Remplissez la <Out href="https://support.google.com/business/contact/api_default">demande d&apos;accès</Out> : choisissez « Application for Basic API Access », avec l&apos;adresse Google qui gère la fiche.</>,
          <>Après l&apos;accord, activez dans le projet « My Business Business Information API » et « My Business Place Actions API ».</>,
          <>Créez un identifiant OAuth « Application Web » avec cette adresse de redirection : <code className="break-all rounded bg-sunken px-1.5 py-0.5 text-xs">{d.redirect_uri}</code></>,
          <>Dans Render (service API), ajoutez <code className="text-xs">VENIO_GOOGLE_CLIENT_ID</code> et <code className="text-xs">VENIO_GOOGLE_CLIENT_SECRET</code>. Le bouton apparaît alors pour l&apos;équipe Veanio seulement, pour le tester.</>,
          <>Faites valider l&apos;écran de connexion par Google (Google Auth Platform › Centre de validation), puis ajoutez <code className="text-xs">VENIO_GOOGLE_BUSINESS_OPEN=true</code> pour l&apos;ouvrir à tous les clients.</>,
        ]} />
        <CopyText label="Texte prêt pour la demande d'accès (en anglais)" text={API_REQUEST} />
      </Card>

      <Card className="space-y-4">
        <CardHeader title="3. Partenaire officiel Google" description="Le bouton apparaît sans action du client, comme sur les grandes plateformes. Google choisit ses partenaires et peut refuser." action={<Badge tone="warning">Candidature à envoyer</Badge>} />
        <Steps items={[
          <>Envoyez la <Out href="https://services.google.com/fb/forms/reservationsappointmentsonlinebooking-interestform/">demande de partenariat</Out> avec le texte ci-dessous.</>,
          <>Si Google accepte, il faudra développer l&apos;envoi quotidien des clients, de leurs liens et de leurs prestations, puis passer la vérification (4 à 8 semaines en général).</>,
        ]} />
        <CopyText label="Texte prêt pour la candidature (en anglais)" text={PARTNER} />
      </Card>

      <Card padded={false} className="relative overflow-x-auto">
        <div className="border-b border-line px-5 py-3"><p className="font-medium">Clients prêts pour Google : {ready} sur {d.merchants.length}</p>
          <p className="text-sm text-ink-muted">Google doit retrouver l&apos;établissement sur Maps : adresse, ville et téléphone sont nécessaires.</p></div>
        <table className="w-full min-w-[620px] text-left text-sm">
          <thead className="border-b border-line text-xs text-ink-muted"><tr><th className="px-5 py-2">Client</th><th className="px-3 py-2">Métier</th><th className="px-3 py-2">Fiche complète</th><th className="px-3 py-2">Lien publié</th><th className="px-3 py-2">Rendez-vous Google</th></tr></thead>
          <tbody className="divide-y divide-line">
            {d.merchants.length === 0 && <tr><td colSpan={5} className="px-5 py-4 text-ink-muted">Aucun client pour l&apos;instant.</td></tr>}
            {d.merchants.map((m) => (
              <tr key={m.id}>
                <td className="px-5 py-2.5"><Link className="font-medium underline" href={`/crm/compte?id=${m.id}`}>{m.name}</Link>{m.city && <span className="block text-xs text-ink-muted">{m.city}</span>}</td>
                <td className="px-3 py-2.5">{VERTICALS[m.vertical] ?? m.vertical}</td>
                <td className="px-3 py-2.5">{m.missing.length === 0 ? <span className="inline-flex items-center gap-1"><Check aria-hidden className="h-4 w-4 text-success" />Oui</span> : <span className="text-ink-muted">Manque : {m.missing.join(", ")}</span>}</td>
                <td className="px-3 py-2.5">{m.published_at ? "Oui" : "—"}</td>
                <td className="px-3 py-2.5">{m.google_bookings}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
