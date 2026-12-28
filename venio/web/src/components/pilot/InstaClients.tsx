"use client";
// Instagram chez les clients : qui s'en sert, et ce qu'il reste à faire chez Meta pour ouvrir l'envoi automatique à tous.
import { Copy, ExternalLink, ListChecks } from "lucide-react";
import { useState } from "react";
import { Sheet } from "@/components/agenda/Sheet";
import { useStaff } from "@/components/crm/CrmShell";
import { useLoad } from "@/components/pilot/common";
import { Badge, Button, Card, useToast } from "@/components/ui";
import { mb } from "@/lib/publications";

type Data = { ready: boolean; configured: boolean; open: boolean; pilots: string[]; stored: number; stored_max: number; redirect_uri: string; deauthorize_uri: string; deletion_uri: string;
  clients: { id: string; name: string; username: string | null; connected_at: string | null; error: string | null; published: number; planned: number }[] };
const plural = (n: number, w: string) => `${n} ${w}${n > 1 ? "s" : ""}`;

export function InstaClients() {
  const staff = useStaff(), { data: d } = useLoad<Data>("/crm/instagram-clients"), [steps, setSteps] = useState(false);
  if (!d?.ready) return null;
  return (
    <section aria-label="Instagram de vos clients" className="space-y-4 border-t border-line pt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-xl font-semibold">Instagram de vos clients</h2><p className="mt-0.5 text-sm text-ink-muted">Leur rubrique Instagram : publications, idées et résultats.</p></div>
        {!d.open && staff.can.manage_access && <Button size="sm" variant="secondary" icon={<ListChecks className="h-4 w-4" />} onClick={() => setSteps(true)}>Ouvrir à tous</Button>}
      </div>
      <Card>
        <p className="flex flex-wrap items-center gap-2 text-sm"><Badge tone={d.open ? "good" : "warning"}>{d.open ? "Envoi automatique ouvert" : "Envoi automatique en attente"}</Badge>
          <span className="text-ink-muted">{d.open ? "Chaque client peut relier son compte." : "Vos clients préparent et programment, puis partagent depuis leur téléphone. L'accord de Meta manque encore."}</span></p>
        {d.clients.length === 0 ? <p className="mt-4 text-sm text-ink-muted">Aucun client ne s&apos;en sert pour l&apos;instant.</p> : (
          <ul className="mt-3 divide-y divide-line">{d.clients.map((c) => <li key={c.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2.5 text-sm"><span className="font-medium">{c.name}{c.username && <span className="font-normal text-ink-muted"> @{c.username}</span>}</span><span className="text-ink-muted">{c.error ? <span className="text-danger">À reconnecter</span> : c.connected_at ? "Relié" : "À la main"}, {plural(c.published, "publiée")}, {plural(c.planned, "prévue")}</span></li>)}</ul>)}
        <p className="mt-3 text-xs text-ink-muted">Vidéos en attente, les vôtres comprises : {mb(d.stored)} sur {mb(d.stored_max)}.</p>
      </Card>
      {steps && <Steps d={d} onClose={() => setSteps(false)} />}
    </section>
  );
}

function Steps({ d, onClose }: { d: Data; onClose: () => void }) {
  const toast = useToast(), copy = (t: string) => navigator.clipboard.writeText(t).then(() => toast("Copié")).catch(() => toast("Copie impossible", "error"));
  const Line = ({ label, t }: { label: string; t: string }) => <div className="mt-2"><p className="text-xs text-ink-muted">{label}</p><div className="mt-1 flex items-center gap-2 rounded-control bg-sunken px-3 py-2"><code className="min-w-0 flex-1 break-all text-xs">{t}</code><button type="button" aria-label={`Copier : ${label}`} onClick={() => copy(t)} className="rounded p-1.5 hover:bg-surface"><Copy className="h-4 w-4" /></button></div></div>;
  return (
    <Sheet title="Ouvrir l'envoi automatique" subtitle="Accord à demander à Meta, sur ordinateur" onClose={onClose}>
      <p className="mb-5 text-sm">Pour publier sur des comptes qui ne sont pas à vous, Meta vérifie votre entreprise et votre application.</p>
      <ol className="list-decimal space-y-5 pl-5 text-sm">
        <li>{d.configured ? "Votre application Meta est déjà reliée à Veanio." : "Reliez d'abord le compte Instagram de Veanio, plus bas sur cette page : cela crée l'application Meta."}</li>
        <li>Dans l&apos;application, ouvrez Instagram, puis « Business login settings », et collez ces trois adresses.
          <Line label="OAuth redirect URIs (à ajouter à celle qui existe)" t={d.redirect_uri} /><Line label="Deauthorize callback URL" t={d.deauthorize_uri} /><Line label="Data deletion request URL" t={d.deletion_uri} /></li>
        <li>Dans les réglages de l&apos;application : une icône de 1024 pixels, la catégorie, une adresse e-mail, et la politique de confidentialité.<Line label="Privacy policy URL" t="https://veanio.fr/legal/confidentialite" /></li>
        <li>Lancez la vérification de l&apos;entreprise (« Business verification ») avec vos papiers officiels.</li>
        <li>Demandez l&apos;accès avancé (« App Review », « Advanced Access ») pour ces trois autorisations. Meta veut une courte vidéo qui montre chacune en marche.
          <Line label="Profil" t="instagram_business_basic" /><Line label="Publier" t="instagram_business_content_publish" /><Line label="Chiffres" t="instagram_business_manage_insights" /></li>
        <li>En attendant, un client pilote peut essayer : ajoutez son compte dans « App roles », puis écrivez le nom de sa page (après « /r/ ») sur Render.<Line label="Sur Render, service API" t="VENIO_INSTAGRAM_PILOTS" /></li>
        <li>Une fois l&apos;accord reçu, mettez cette valeur à « true » sur Render : tous vos clients pourront relier leur compte.<Line label="Sur Render, service API" t="VENIO_INSTAGRAM_OPEN" /></li>
      </ol>
      <a href="https://developers.facebook.com/apps" target="_blank" rel="noreferrer" className="mt-6 inline-flex min-h-11 items-center gap-1.5 text-sm font-medium underline underline-offset-2">Ouvrir Meta for Developers<ExternalLink aria-hidden className="h-4 w-4" /></a>
    </Sheet>
  );
}
