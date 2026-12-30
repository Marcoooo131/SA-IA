"use client";
import { Package, HeartHandshake, CreditCard, ExternalLink, FileText, Gift, Headset, Tag, IdCard, LifeBuoy, LogOut, MessageSquare, Monitor, Palmtree, PhoneMissed, Settings, Star, Store } from "lucide-react";
import { useRouter } from "next/navigation";
import { LANGUE } from "@/langues/langue";
import { useMe } from "@/components/AppShell";
import { LinkItem, List, Section } from "@/components/mobile/parts";
import { api } from "@/lib/api";
import { DEMO, publicPagePath, withBase } from "@/lib/routes";

const ic = "h-5 w-5";

export default function MobileMenu() {
  const me = useMe();
  const router = useRouter();
  const logout = async () => {
    try { await api("/auth/logout", { method: "POST" }); } catch { /* on redirige quand même */ }
    try { sessionStorage.removeItem("veanio-intro-vue"); } catch { /* rien */ }
    if (DEMO) router.replace("/connexion"); else window.location.assign("/connexion?suite=/m");
  };

  return (
    <div className="space-y-6">
      <div className="rounded-card bg-surface shadow-card px-4 py-3">
        <p className="truncate text-sm font-semibold text-ink">{me.tenant.name}</p>
        <p className="truncate text-xs text-ink-muted">{me.user.email}</p>
      </div>

      {me.role !== "employee" && <>
      <Section title="Mon activité">
        <List>
          <LinkItem href={withBase(publicPagePath(me.tenant.slug))} external icon={<ExternalLink className={ic} />} title="Ma page de réservation" text={me.public_url} />
          <LinkItem href="/app/appels" icon={<PhoneMissed className={ic} />} title="Appels manqués" />
          <LinkItem href="/app/messages" icon={<MessageSquare className={ic} />} title="Messages" />
          <LinkItem href="/app/promotions" icon={<Tag className={ic} />} title="Promotions" text="Remises sur vos prestations" />
          {LANGUE === "fr" && <LinkItem href="/app/devis" icon={<FileText className={ic} />} title="Devis et plans" text="Tarifs, devis calculés, plans cotés" />}
          <LinkItem href="/app/stock" icon={<Package className={ic} />} title="Stock" text="Produits, commandes, alertes" />
          <LinkItem href="/app/fidelite" icon={<Gift className={ic} />} title="Fidélité" text="Scanner une carte, ajouter des points" />
          <LinkItem href="/app/avis" icon={<Star className={ic} />} title="Avis clients" />
        </List>
      </Section>

      <Section title="Réglages">
        <List>
          <LinkItem href="/app/ma-page" icon={<Store className={ic} />} title="Ma page" text="Prestations, photos, présentation" />
          <LinkItem href="/app/employes" icon={<IdCard className={ic} />} title="Employés" text="Équipe, congés, heures" />
          <LinkItem href="/app/parametres" icon={<Settings className={ic} />} title="Paramètres" text="Horaires, coordonnées, alertes" />
          <LinkItem href="/app/abonnement" icon={<CreditCard className={ic} />} title="Abonnement" />
          <LinkItem href="/app/parrainage" icon={<HeartHandshake className={ic} />} title="Parrainage" text="Mon code et mes mois gagnés" />
          <LinkItem href="/app/contact" icon={<Headset className={ic} />} title="Contacter Veanio" text={me.support_unread ? "Une réponse vous attend" : "Question, problème, idée"} />
          <LinkItem href={withBase("/guide")} external icon={<LifeBuoy className={ic} />} title="Aide" text="Le guide illustré" />
          <LinkItem href="/app" icon={<Monitor className={ic} />} title="Version complète" text="Toutes les fonctions de Veanio" />
        </List>
      </Section>
      </>}

      {me.role === "employee" && (
        <List>
          <LinkItem href="/app/mon-espace" icon={<Palmtree className={ic} />} title="Congés et heures" text="Demander un congé, déclarer des heures" />
        </List>
      )}

      <button type="button" onClick={logout}
        className="flex w-full items-center justify-center gap-2 rounded-card bg-surface shadow-card px-4 py-3 text-sm font-medium text-danger active:bg-sunken">
        <LogOut aria-hidden className="h-4 w-4" />Se déconnecter
      </button>
    </div>
  );
}
