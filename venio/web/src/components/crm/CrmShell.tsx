"use client";
import { ArrowLeftRight, Building2, History, LayoutDashboard, LogOut, MessagesSquare, MapPin, Phone, ShieldCheck, Target, Wallet } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState } from "react";
import { Alert, Badge, Logo, Spinner, ToastProvider, cx } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import { STAFF_ROLES, type StaffMe } from "@/lib/crm";
import { DEMO } from "@/lib/routes";

const StaffContext = createContext<StaffMe | null>(null);
export const useStaff = () => useContext(StaffContext)!;

const NAV = [
  { href: "/crm", label: "Tableau de bord", Icon: LayoutDashboard, min: 0 },
  { href: "/crm/comptes", label: "Comptes clients", Icon: Building2, min: 0 },
  { href: "/crm/demandes", label: "Demandes clients", Icon: MessagesSquare, min: 0 },
  { href: "/crm/prospection", label: "Prospection", Icon: Target, min: 0 },
  { href: "/crm/vendeurs", label: "Vendeurs", Icon: Wallet, min: 0 },
  { href: "/crm/google", label: "Fiches Google", Icon: MapPin, min: 0 },
  { href: "/crm/numeros", label: "Numéros Veanio", Icon: Phone, min: 1 },
  { href: "/crm/equipe", label: "Équipe & accès", Icon: ShieldCheck, min: 1 },
  { href: "/crm/journal", label: "Journal", Icon: History, min: 1 },
];

export function CrmShell({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<StaffMe | null>(null);
  const [denied, setDenied] = useState(false);
  const [waiting, setWaiting] = useState(0);   // demandes de clients sans réponse
  const router = useRouter();
  const path = usePathname().replace(/\/$/, "") || "/crm";

  useEffect(() => {
    api<StaffMe>("/crm/me").then(setMe).catch((e) => {
      if (e instanceof ApiError && e.status === 401) router.replace("/connexion?suite=/crm");
      else setDenied(true);
    });
  }, [router]);

  useEffect(() => {
    if (!me) return;
    const count = () => api<{ open: number }>("/crm/support").then((r) => setWaiting(r.open)).catch(() => {});
    count();
    window.addEventListener("veanio:demandes", count);   // réponse envoyée ou demande terminée
    return () => window.removeEventListener("veanio:demandes", count);
  }, [me, path]);

  if (denied) return (
    <main className="mx-auto max-w-md px-5 py-20">
      <Logo />
      <h1 className="mt-8 text-2xl font-semibold">Back-office réservé à l&apos;équipe Veanio</h1>
      <p className="mt-2 text-ink-muted">Votre compte n&apos;a pas accès au back-office. Un administrateur peut vous l&apos;ouvrir depuis « Équipe & accès ».</p>
      <Link href="/app" className="mt-6 inline-block font-medium text-signal-strong underline underline-offset-2">Retour à mon espace</Link>
    </main>
  );
  if (!me) return <div className="flex min-h-dvh items-center justify-center text-ink-muted"><Spinner label="Chargement du back-office…" /></div>;

  const logout = async () => {
    try { await api("/auth/logout", { method: "POST" }); } catch { /* on redirige quand même */ }
    if (DEMO) router.replace("/connexion"); else window.location.assign("/connexion");
  };
  const link = "flex items-center gap-2 rounded-control px-2.5 py-1.5 text-sm text-ink-muted hover:bg-sunken hover:text-ink";

  return (
    <StaffContext.Provider value={me}>
      <ToastProvider>
        <div className="min-h-dvh md:grid md:grid-cols-[232px_1fr]">
          <aside className="border-b border-line bg-ink text-white md:sticky md:top-0 md:flex md:h-dvh md:flex-col md:border-b-0">
            <div className="flex items-center gap-2 px-4 pt-4 pb-3">
              <Link href="/crm" aria-label="Back-office Veanio"><Logo inverted /></Link>
              <span className="rounded bg-white/15 px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide">CRM</span>
            </div>
            <nav aria-label="Back-office" className="flex gap-1 overflow-x-auto px-3 pb-2 md:flex-col md:pb-0">
              {NAV.filter((n) => n.min === 0 || me.can.manage_staff).map(({ href, label, Icon }) => {
                const active = href === "/crm" ? path === "/crm" : path.startsWith(href) || (href === "/crm/comptes" && path.startsWith("/crm/compte"));
                return (
                  <Link key={href} href={href} aria-current={active ? "page" : undefined}
                    className={cx("flex items-center gap-2.5 whitespace-nowrap rounded-control px-2.5 py-2 text-sm font-medium transition-colors",
                      active ? "bg-white text-ink" : "text-white/75 hover:bg-white/10 hover:text-white")}>
                    <Icon aria-hidden className="h-4 w-4 shrink-0" strokeWidth={1.75} />{label}
                    {href === "/crm/demandes" && waiting > 0 && <span className="ml-auto grid h-5 min-w-5 place-items-center rounded-full bg-danger px-1 text-xs font-semibold text-white" aria-label={`${waiting} sans réponse`}>{waiting}</span>}
                  </Link>
                );
              })}
            </nav>
            <div className="mt-auto flex flex-wrap gap-0.5 border-t border-white/15 px-3 py-2 md:block md:space-y-0.5 md:p-3">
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
              {children}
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
