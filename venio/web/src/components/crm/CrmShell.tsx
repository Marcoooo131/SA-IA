"use client";
import { PageTransition, ThreadLoader } from "@/components/motion";
import { ArrowLeftRight, Building2, CalendarDays, ChartLine, Code2, Coins, History, LayoutDashboard, LogOut, Mail, Menu, MessagesSquare, MapPin, Phone, PiggyBank, Presentation, ShieldCheck, Siren, Target, UserPlus, UserSearch, Wallet, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState } from "react";
import { Alert, Badge, Logo, Spinner, ToastProvider, cx } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import { STAFF_ROLES, type StaffMe } from "@/lib/crm";
import { DEMO } from "@/lib/routes";

const StaffContext = createContext<StaffMe | null>(null);
export const useStaff = () => useContext(StaffContext)!;

type Item = { href: string; label: string; Icon: typeof Phone; min?: number };
const NAV: { title: string | null; items: Item[] }[] = [
  { title: null, items: [{ href: "/crm", label: "Tableau de bord", Icon: LayoutDashboard }, { href: "/crm/reunion", label: "Synthèse et réunion", Icon: Presentation }] },
  { title: "Clients", items: [
    { href: "/crm/contacts", label: "Contacts du site", Icon: UserPlus },
    { href: "/crm/comptes", label: "Comptes clients", Icon: Building2 }, { href: "/crm/demandes", label: "Demandes clients", Icon: MessagesSquare }, { href: "/crm/prospection", label: "Prospection", Icon: Target }, { href: "/crm/mails-prospects", label: "Mails prospects", Icon: Mail }, { href: "/crm/linkedin", label: "LinkedIn", Icon: UserSearch },
    { href: "/crm/vendeurs", label: "Vendeurs", Icon: Wallet }, { href: "/crm/google", label: "Fiches Google", Icon: MapPin }, { href: "/crm/numeros", label: "Numéros Veanio", Icon: Phone, min: 1 }] },
  { title: "Pilotage", items: [
    { href: "/crm/budget", label: "Budget", Icon: PiggyBank }, { href: "/crm/ia", label: "Coût de l'IA", Icon: Coins }, { href: "/crm/marketing", label: "Marketing", Icon: CalendarDays }, { href: "/crm/reseaux", label: "Réseaux sociaux", Icon: ChartLine }, { href: "/crm/developpement", label: "Développement", Icon: Code2 }] },
  { title: "Équipe", items: [{ href: "/crm/pannes", label: "Pannes", Icon: Siren }, { href: "/crm/equipe", label: "Équipe et accès", Icon: ShieldCheck, min: 1 }, { href: "/crm/journal", label: "Journal", Icon: History, min: 1 }] },
];

export function CrmShell({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<StaffMe | null>(null);
  const [denied, setDenied] = useState(false);
  const [open, setOpen] = useState(false);   // menu sur téléphone
  const [waiting, setWaiting] = useState(0);   // demandes de clients sans réponse
  const [fresh, setFresh] = useState(0);   // contacts du site à appeler
  const [replies, setReplies] = useState(0);   // réponses de prospects non lues
  const router = useRouter();
  const path = usePathname().replace(/\/$/, "") || "/crm";

  useEffect(() => {
    api<StaffMe>("/crm/me").then(setMe).catch((e) => {
      if (e instanceof ApiError && e.status === 401) router.replace("/connexion?suite=/crm");
      else setDenied(true);
    });
  }, [router]);

  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!me) return;
    const count = () => api<{ open: number }>("/crm/support").then((r) => setWaiting(r.open)).catch(() => {});
    count();
    window.addEventListener("veanio:demandes", count);   // réponse envoyée ou demande terminée
    return () => window.removeEventListener("veanio:demandes", count);
  }, [me, path]);
  useEffect(() => {
    if (!me) return;
    const count = () => api<{ count: number }>("/crm/contacts/new").then((r) => setFresh(r.count ?? 0)).catch(() => {});
    count();
    window.addEventListener("veanio:contacts", count);   // suivi mis à jour
    return () => window.removeEventListener("veanio:contacts", count);
  }, [me, path]);
  useEffect(() => {
    if (!me) return;
    const count = () => api<{ unread: number }>("/crm/prospect-mails/unread").then((r) => setReplies(r.unread)).catch(() => {});
    count();
    window.addEventListener("veanio:reponses", count);   // réponse lue
    return () => window.removeEventListener("veanio:reponses", count);
  }, [me, path]);

  if (denied) return (
    <main className="mx-auto max-w-md px-5 py-20">
      <Logo />
      <h1 className="mt-8 text-2xl font-semibold">Back-office réservé à l&apos;équipe Veanio</h1>
      <p className="mt-2 text-ink-muted">Votre compte n&apos;a pas accès au back-office. Un administrateur peut vous l&apos;ouvrir depuis « Équipe & accès ».</p>
      <Link href="/app" className="mt-6 inline-block font-medium text-signal-strong underline underline-offset-2">Retour à mon espace</Link>
    </main>
  );
  if (!me) return <ThreadLoader className="min-h-dvh" label="Ouverture du back-office…" />;

  const logout = async () => {
    try { await api("/auth/logout", { method: "POST" }); } catch { /* on redirige quand même */ }
    if (DEMO) router.replace("/connexion"); else window.location.assign("/connexion");
  };
  const isActive = (href: string) => (href === "/crm" ? path === "/crm" : path.startsWith(href) || (href === "/crm/comptes" && path.startsWith("/crm/compte")));
  const current = NAV.flatMap((g) => g.items).find((n) => isActive(n.href));
  const dot = (n: number, what: string) => n > 0 && <span className="ml-auto grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-danger px-1 text-xs font-semibold text-white" aria-label={`${n} ${what}`}>{n}</span>;
  const badge = dot(waiting, "demande(s) sans réponse"), mailBadge = dot(replies, "réponse(s) de prospects à lire");
  const link = "flex items-center gap-2 rounded-control px-2.5 py-1.5 text-sm text-ink-muted hover:bg-sunken hover:text-ink";

  return (
    <StaffContext.Provider value={me}>
      <ToastProvider>
        <div className="min-h-dvh md:grid md:grid-cols-[233px_1fr]">
          <aside className="sticky top-0 z-20 border-b border-line bg-ink text-white print:hidden md:top-0 md:flex md:h-dvh md:flex-col md:border-b-0">
            <div className="flex items-center gap-2 px-4 py-3 md:pt-4">
              <Link href="/crm" aria-label="Back-office Veanio" className="shrink-0"><Logo inverted /></Link>
              <span className="rounded bg-white/15 px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide">CRM</span>
              <button type="button" aria-expanded={open} aria-controls="crm-menu" onClick={() => setOpen(!open)} className="ml-auto inline-flex min-h-11 min-w-0 items-center gap-2 rounded-control border border-white/25 px-3 text-sm font-medium md:hidden">
                {open ? <X aria-hidden className="h-4 w-4" /> : <Menu aria-hidden className="h-4 w-4" />}<span className="truncate">{open ? "Fermer" : current?.label ?? "Menu"}</span>{!open && dot(waiting + replies + fresh, "à traiter")}
              </button>
            </div>
            <nav id="crm-menu" aria-label="Back-office" className={cx("gap-0.5 overflow-y-auto px-3 pb-3 md:flex md:min-h-0 md:flex-1 md:flex-col md:pb-0", open ? "flex flex-col" : "hidden")}>
              {NAV.map((g) => ({ ...g, items: g.items.filter((n) => !n.min || me.can.manage_staff) })).filter((g) => g.items.length).map((g) => (
                <div key={g.title ?? "accueil"} className="mt-3 first:mt-0">
                  {g.title && <p className="px-2.5 pb-1 text-xs text-white/60">{g.title}</p>}
                  <div className="grid grid-cols-2 gap-0.5 md:grid-cols-1">{g.items.map(({ href, label, Icon }) => {
                    const active = isActive(href);
                    return (
                      <Link key={href} href={href} aria-current={active ? "page" : undefined}
                        className={cx("flex min-h-10 items-center gap-2.5 rounded-control px-2.5 py-1.5 text-sm font-medium leading-tight transition-colors md:min-h-0",
                          active ? "bg-white text-ink" : "text-white/75 hover:bg-white/10 hover:text-white")}>
                        <Icon aria-hidden className="h-4 w-4 shrink-0" strokeWidth={1.75} />{label}
                        {href === "/crm/contacts" && dot(fresh, "contact(s) à appeler")}{href === "/crm/demandes" && badge}{href === "/crm/mails-prospects" && mailBadge}
                      </Link>
                    );
                  })}</div>
                </div>
              ))}
            </nav>
            <div className={cx("mt-auto flex-wrap gap-0.5 border-t border-white/15 px-3 py-2 md:block md:space-y-0.5 md:p-3", open ? "flex" : "hidden")}>
              <Link href="/app" className={cx(link, "text-white/75 hover:bg-white/10 hover:text-white")}>
                <ArrowLeftRight aria-hidden className="h-4 w-4" strokeWidth={1.75} />Espace entreprise
              </Link>
              <button type="button" className={cx(link, "text-white/75 hover:bg-white/10 hover:text-white md:w-full")} onClick={logout}>
                <LogOut aria-hidden className="h-4 w-4" strokeWidth={1.75} />Se déconnecter
              </button>
              <div className="hidden px-2.5 pt-2 md:block">
                <p className="truncate text-xs text-white/80">{me.full_name}</p>
                <p className="truncate text-xs text-white/60">{STAFF_ROLES[me.role].label}</p>
              </div>
            </div>
          </aside>
          <main className="min-w-0 px-4 py-6 md:px-10 md:py-8">
            <div className="mx-auto max-w-6xl">
              {DEMO && <div className="mb-5"><Alert kind="info">Démonstration : comptes et chiffres fictifs, générés dans ce navigateur. Les actions ne sont pas enregistrées.</Alert></div>}
              <PageTransition>{children}</PageTransition>
            </div>
          </main>
        </div>
      </ToastProvider>
    </StaffContext.Provider>
  );
}

export function PageTitle({ title, sub, action }: { title: string; sub?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {sub && <p className="mt-1 text-sm text-ink-muted">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

export function RoleBadge({ role }: { role: keyof typeof STAFF_ROLES }) {
  return <Badge tone={role === "owner" ? "accent" : role === "admin" ? "info" : "neutral"}>{STAFF_ROLES[role].label}</Badge>;
}
