"use client";
import { ChevronDown, HeartHandshake, CalendarDays, CreditCard, ExternalLink, Inbox, LifeBuoy, LayoutDashboard, LogOut, MessageSquare, PhoneMissed, Store, RotateCcw, Send, Settings, ShieldCheck, Smartphone, Star, Users, Workflow, Gift, IdCard, Palmtree, Headset, Tag } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { Alert, Logo, Spinner, ToastProvider, cx } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import { DEMO, publicPagePath, withBase } from "@/lib/routes";

export type Me = {
  user: { id: string; email: string; full_name: string; email_verified?: boolean };
  role: "owner" | "admin" | "member" | "employee";
  staff_role?: string | null;
  tenant: { id: string; slug: string; name: string; vertical: string; timezone: string; is_demo?: boolean;
    complement?: { enabled: boolean; provider: string; booking_url: string | null } };
  subscription: { status: string; trial_ends_at: string | null; plan_name: string } | null;
  access?: { state: string; public_blocked: boolean; days_left: number | null; grace_ends_at: string | null };
  public_url: string;
  support_unread?: number;   // réponses de Veanio pas encore lues
};

export const MeContext = createContext<Me | null>(null);
export const useMe = () => useContext(MeContext)!;

// Seules les rubriques réellement disponibles apparaissent (pas d'entrée vers un écran inexistant).
const NAV = [
  { href: "/app", label: "Tableau de bord", Icon: LayoutDashboard },
  { href: "/app/dossiers", label: "Demandes", Icon: Inbox },
  { href: "/app/ma-page", label: "Ma page", Icon: Store },
  { href: "/app/promotions", label: "Promotions", Icon: Tag },
  { href: "/app/appels", label: "Appels manqués", Icon: PhoneMissed },
  { href: "/app/messages", label: "Messages", Icon: MessageSquare },
  { href: "/app/agenda", label: "Agenda", Icon: CalendarDays },
  { href: "/app/clients", label: "Clients", Icon: Users },
  { href: "/app/employes", label: "Employés", Icon: IdCard },
  { href: "/app/parcours", label: "Parcours", Icon: Workflow },
  { href: "/app/avis", label: "Avis", Icon: Star },
  { href: "/app/fidelite", label: "Fidélité", Icon: Gift },
  { href: "/app/parrainage", label: "Parrainage", Icon: HeartHandshake },
  { href: "/app/envois", label: "Envois", Icon: Send },
  { href: "/app/parametres", label: "Paramètres", Icon: Settings },
  { href: "/app/contact", label: "Contacter Veanio", Icon: Headset },
];

// Salarié : son agenda, ses congés et ses heures.
const EMPLOYEE_NAV = [
  { href: "/app/agenda", label: "Agenda", Icon: CalendarDays },
  { href: "/app/mon-espace", label: "Congés et heures", Icon: Palmtree },
];

// Complément Planity : la prise de rendez-vous se fait sur Planity, ces rubriques ne servent pas.
const COMPLEMENT_HIDDEN = ["/app/dossiers", "/app/parcours"];

export function AppShell({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const router = useRouter();
  const path = usePathname();
  // Téléphone : le menu du compte est replié, et la rubrique ouverte reste visible dans la barre défilante.
  const [menu, setMenu] = useState(false);
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    setMenu(false);
    const el = nav.current?.querySelector<HTMLElement>('[aria-current="page"]');
    if (el && nav.current) nav.current.scrollLeft = el.offsetLeft - nav.current.offsetLeft - 24;
  }, [path, me]);

  useEffect(() => {
    api<Me>("/auth/me").then(setMe).catch((e) => {
      if (e instanceof ApiError && e.status === 401) router.replace("/connexion");
    });
    const read = () => setMe((m) => m && { ...m, support_unread: Math.max(0, (m.support_unread ?? 0) - 1) });
    window.addEventListener("veanio:reponse-lue", read);
    return () => window.removeEventListener("veanio:reponse-lue", read);
  }, [router]);

  // Sans abonnement payé, seuls l'abonnement et le contact avec Veanio sont ouverts (la démo n'est jamais bloquée).
  const locked = !!me?.access?.public_blocked && !me.tenant.is_demo;
  const onBilling = path.startsWith("/app/abonnement") || path.startsWith("/app/contact");
  // Salarié : accès réduit à son agenda et à son espace.
  const employee = me?.role === "employee";
  const onAgenda = EMPLOYEE_NAV.some((n) => path.startsWith(n.href));
  useEffect(() => { if (locked && !onBilling && !employee) router.replace("/app/abonnement"); }, [locked, onBilling, employee, router]);
  useEffect(() => { if (employee && !onAgenda) router.replace("/app/agenda"); }, [employee, onAgenda, router]);

  if (me && employee && locked) return <div className="flex min-h-dvh items-center justify-center p-6 text-center text-ink-muted">L&apos;abonnement de {me.tenant.name} n&apos;est pas actif pour le moment. Contactez votre responsable.</div>;
  if (!me || (locked && !onBilling && !employee) || (employee && !onAgenda)) return <div className="flex min-h-dvh items-center justify-center text-ink-muted"><Spinner label="Chargement de votre espace…" /></div>;
  const trialDays = me.subscription?.status === "trialing" && me.subscription.trial_ends_at
    ? Math.max(0, Math.ceil((new Date(me.subscription.trial_ends_at).getTime() - Date.now()) / 86400000)) : null;
  // La déconnexion aboutit toujours, même si le réseau ou la session posent problème.
  const logout = async () => {
    try { await api("/auth/logout", { method: "POST" }); } catch { /* on redirige quand même */ }
    if (DEMO) router.replace("/connexion"); else window.location.assign("/connexion");
  };
  const unread = me.support_unread ? <span className="ml-auto grid h-5 min-w-5 place-items-center rounded-full bg-danger px-1 text-xs font-semibold text-white" aria-label={`${me.support_unread} réponse(s) non lue(s)`}>{me.support_unread}</span> : null;
  const linkClass = "flex items-center gap-2 rounded-control px-2.5 py-1.5 text-sm text-ink-muted hover:bg-sunken hover:text-ink";

  return (
    <MeContext.Provider value={me}>
      <ToastProvider>
        <div className="min-h-dvh md:grid md:grid-cols-[232px_1fr]">
          <aside className="border-b border-line bg-surface md:sticky md:top-0 md:flex md:h-dvh md:flex-col md:border-b-0 md:border-r">
            <div className="flex items-center justify-between gap-3 px-4 pb-2 pt-3 md:pb-3 md:pt-4">
              <Link href="/app" aria-label="Veanio, tableau de bord"><Logo /></Link>
              <button type="button" aria-expanded={menu} aria-controls="menu-compte" onClick={() => setMenu(!menu)} className="flex min-w-0 items-center gap-1.5 rounded-control border border-line px-2.5 py-1.5 text-sm font-medium md:hidden">
                <span className="truncate">{me.tenant.name}</span><ChevronDown aria-hidden className={cx("h-4 w-4 shrink-0 transition-transform", menu && "rotate-180")} />
              </button>
            </div>
            <div className="mx-3 mb-3 hidden rounded-control border md:block border-line px-2.5 py-2">
              <p className="truncate text-sm font-medium text-ink">{me.tenant.name}</p>
              <p className="truncate text-xs text-ink-subtle">{employee ? `Accès salarié · ${me.user.full_name}` : <>{me.subscription?.plan_name ?? "Espace entreprise"}{trialDays !== null && ` · essai : ${trialDays} j`}</>}</p>
            </div>
            <nav ref={nav} aria-label="Navigation principale" className="flex gap-1 overflow-x-auto px-3 pb-2 md:flex-col md:pb-0">
              {!locked && (employee ? EMPLOYEE_NAV : NAV.filter((n) => !(me.tenant.complement?.enabled && COMPLEMENT_HIDDEN.includes(n.href)) && !(n.href === "/app/employes" && me.role === "member"))).map(({ href, label, Icon }) => {
                const active = href === "/app" ? path === "/app" || path === "/app/" : path.startsWith(href);
                return (
                  <Link key={href} href={href} aria-current={active ? "page" : undefined}
                    className={cx("flex items-center gap-2.5 whitespace-nowrap rounded-control px-2.5 py-2 text-sm font-medium transition-colors", href === "/app/contact" && "md:hidden",   // ordinateur : en bas, toujours visible
                      active ? "bg-ink text-white" : "text-ink-muted hover:bg-sunken hover:text-ink")}>
                    <Icon aria-hidden className="h-4 w-4 shrink-0" strokeWidth={1.75} />{label}
                    {href === "/app/contact" && !active && unread}
                  </Link>
                );
              })}
            </nav>
            <div id="menu-compte" className={cx("mt-auto grid-cols-2 gap-0.5 border-t border-line px-3 py-2 md:block md:space-y-0.5 md:p-3", menu ? "grid" : "hidden")}>
              {!employee && (
                <Link href="/app/abonnement" className={cx(linkClass, path.startsWith("/app/abonnement") && "bg-sunken text-ink")}>
                  <CreditCard aria-hidden className="h-4 w-4" strokeWidth={1.75} />Abonnement
                </Link>
              )}
              {!employee && (
                <Link href="/app/contact" className={cx(linkClass, path.startsWith("/app/contact") && "bg-sunken text-ink")}>
                  <Headset aria-hidden className="h-4 w-4" strokeWidth={1.75} />Contacter Veanio{unread}
                </Link>
              )}
              <Link href="/m" className={linkClass}>
                <Smartphone aria-hidden className="h-4 w-4" strokeWidth={1.75} />Version simplifiée
              </Link>
              <a href={withBase(publicPagePath(me.tenant.slug))} target="_blank" rel="noreferrer" className={linkClass}>
                <ExternalLink aria-hidden className="h-4 w-4" strokeWidth={1.75} />Ma page de réservation
              </a>
              {me.staff_role && (
                <Link href="/crm" className={linkClass}>
                  <ShieldCheck aria-hidden className="h-4 w-4" strokeWidth={1.75} />Back-office Veanio
                </Link>
              )}
              {!DEMO && (
                <a href="/application" target="_blank" rel="noreferrer" className={linkClass}>
                  <Smartphone aria-hidden className="h-4 w-4" strokeWidth={1.75} />Application Android
                </a>
              )}
              <a href={withBase("/guide")} target="_blank" rel="noreferrer" className={linkClass}>
                <LifeBuoy aria-hidden className="h-4 w-4" strokeWidth={1.75} />Aide
              </a>
              {DEMO && (
                <button type="button" className={cx(linkClass, "md:w-full")} onClick={async () => {
                  if (confirm("Effacer toutes les données de démonstration de ce navigateur ?")) { const { resetDemo } = await import("@/lib/demo/server"); resetDemo(); router.replace("/"); }
                }}><RotateCcw aria-hidden className="h-4 w-4" strokeWidth={1.75} />Réinitialiser la démo</button>
              )}
              <button type="button" className={cx(linkClass, "md:w-full")} onClick={logout}>
                <LogOut aria-hidden className="h-4 w-4" strokeWidth={1.75} />Se déconnecter
              </button>
              <p className="hidden truncate px-2.5 pt-2 text-xs text-ink-subtle md:block">{me.user.email}</p>
            </div>
          </aside>
          <main className="min-w-0 px-4 py-6 md:px-10 md:py-8">
            <div className="mx-auto max-w-6xl">
              <EmailBanner me={me} />
              {!employee && <AccessBanner me={me} />}
              {children}
            </div>
          </main>
        </div>
      </ToastProvider>
    </MeContext.Provider>
  );
}

/** Adresse email non confirmée : rappel discret, avec renvoi du lien (jamais pour un espace de démonstration). */
function EmailBanner({ me }: { me: Me }) {
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  if (me.user.email_verified !== false || me.tenant.is_demo) return null;
  const resend = async () => {
    setState("sending");
    try { await api("/auth/email/resend", { method: "POST" }); setState("sent"); } catch { setState("error"); }
  };
  return (
    <div className="mb-6"><Alert kind="info">
      Confirmez votre adresse email : un lien a été envoyé à <strong>{me.user.email}</strong>.{" "}
      {state === "sent" ? <>Nouveau lien envoyé.</> : state === "error" ? <>Envoi impossible pour le moment, réessayez plus tard.</> : (
        <button type="button" onClick={resend} disabled={state === "sending"} className="font-semibold underline underline-offset-2">{state === "sending" ? "Envoi…" : "Renvoyer le lien"}</button>
      )}
    </Alert></div>
  );
}

/** Bandeau d'état de l'abonnement : discret pendant l'essai, explicite quand les réservations sont menacées. */
function AccessBanner({ me }: { me: Me }) {
  const a = me.access;
  const path = usePathname();
  if (!a || path.startsWith("/app/abonnement")) return null;
  const link = <Link href="/app/abonnement" className="font-semibold underline underline-offset-2">Voir l&apos;abonnement</Link>;
  let kind: "info" | "warning" | "error" | null = null;
  let text: React.ReactNode = null;
  if (a.state === "trial" && a.days_left !== null && a.days_left <= 5) {
    kind = "info"; text = <>Votre essai gratuit se termine dans {a.days_left} jour(s). Choisissez une offre pour que votre page continue d&apos;accepter des réservations. {link}</>;
  } else if (a.state === "trial_expired") {
    kind = "error"; text = <>Votre essai gratuit est terminé : choisissez une offre pour retrouver tout votre espace. Vos données sont conservées. {link}</>;
  } else if (a.state === "past_due") {
    kind = "warning"; text = <>Le dernier paiement a échoué. Mettez à jour votre carte pour éviter la suspension des réservations. {link}</>;
  } else if (a.state === "restricted" || a.state === "canceled") {
    kind = "error"; text = <>Les nouvelles réservations sont suspendues ({a.state === "canceled" ? "abonnement résilié" : "impayé"}). Les rendez-vous confirmés sont maintenus. {link}</>;
  }
  if (!kind) return null;
  return <div className="mb-6"><Alert kind={kind}>{text}</Alert></div>;
}
