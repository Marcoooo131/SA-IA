"use client";
// Espace vendeur indépendant (style « espace commercial ») : vrais clients rattachés par code, vraies commissions
// (80 € sans engagement, 120 € avec 1 an), prospects attribués depuis le back-office.
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api, errorMessage } from "@/lib/api";
import { euros } from "@/lib/format";

type Point = { label: string; signups: number; conversions: number; commission_cents: number };
type Period = { signups: number; conversions: number; commission_cents: number; series: Point[] };
type Client = { tenant_id: string; name: string; vertical: string; city: string | null; attributed_at: string; source: string;
  state: "essai" | "abonne" | "resilie"; trial_ends_at: string | null; plan_kind: string | null; earned_cents: number; expected_cents: number };
type Commission = { id: string; tenant_name: string; installment: number; plan_kind: string; amount_cents: number; earned_on: string; status: string; paid_at: string | null };
type Prospect = { id: string; name: string; trade: string | null; city: string | null; postal_code: string | null; phone: string | null;
  email: string | null; status: string; notes: string | null; next_action_at: string | null };
type Home = {
  seller: { name: string; first_name: string; email: string; code: string; link: string; phone: string | null; sector: string | null };
  totals: { clients: number; trials: number; paying: number; canceled: number; earned_cents: number; upcoming_cents: number; to_pay_cents: number; paid_cents: number };
  periods: Record<"today" | "week" | "month", Period>;
  clients: Client[]; commissions: Commission[]; prospects: Prospect[];
};
type DemoService = { name: string; duration_min: number | null; price_cents: number | null; price_from: boolean };
type DemoDraft = { business_name: string; logo_url: string | null; color: string | null; address: string | null; source_url: string | null;
  services: DemoService[] };
type DemoPage = { code: string; url: string; business_name: string };
type View = "today" | "week" | "month" | "demo" | "leads" | "clients" | "pay";
type DemoBooking = { id: string; first_name: string | null; service: string | null; starts_at: string | null; created_at: string; phone_end: string | null };
type Demo = { ready: boolean; exists: boolean; name: string | null; number: string | null; number_display: string | null;
  booking_url: string | null; bookings: DemoBooking[]; sms_left_today: number; sms_preview: string };
type Stage = "new" | "call" | "demo" | "won";

const TABS: [View, string][] = [["today", "Aujourd'hui"], ["week", "Cette semaine"], ["month", "Ce mois"], ["demo", "Démo en direct"], ["leads", "Mes leads"], ["clients", "Mes clients"], ["pay", "Paiements"]];
const TITLES = { today: "Aujourd'hui", week: "Ventes de la semaine", month: "Ventes du mois" };
const STAGE_OF: Record<string, Stage | null> = { a_visiter: "new", rappeler: "call", visite: "call", interesse: "demo", signe: "won", refus: null };
const STAGE: Record<Stage, [string, string]> = { new: ["À contacter", "new"], call: ["Appelé", "call"], demo: ["Démo prévue", "demo"], won: ["Signé ✓", "won"] };
const STATE: Record<Client["state"], [string, string]> = { essai: ["Essai gratuit", "demo"], abonne: ["Abonné", "won"], resilie: ["Résilié", "new"] };
const VERT: Record<string, string> = { renovation: "Rénovation", demenagement: "Déménagement", garage: "Garage", immobilier: "Immobilier", coiffure: "Coiffure",
  ongles: "Ongles", menage: "Ménage", garde_enfants: "Baby-sitting", creche: "Crèche", pet_sitting: "Pet sitting", bien_etre: "Bien-être", coaching: "Coaching", sport: "Sport", generique: "Autre activité" };
const day = (d: string | null) => (d ? new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) : "—");
const plan = (k: string | null) => (k === "engagement_12m" ? "Engagement 1 an" : k === "sans_engagement" ? "Sans engagement" : "Formule à venir");

function useCount(to: number) {
  const [v, setV] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const a = from.current, t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / 600);
      const x = Math.round(a + (to - a) * (1 - Math.pow(1 - p, 3)));
      setV(x); from.current = x;
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to]);
  return v;
}
const Num = ({ n, euro }: { n: number; euro?: boolean }) => { const v = useCount(n); return <>{euro ? euros(v * 100) : v.toLocaleString("fr-FR")}</>; };

export default function SellerSpace() {
  const router = useRouter();
  const [data, setData] = useState<Home | null>(null);
  const [error, setError] = useState("");
  const [view, setView] = useState<View>("week");
  const [filter, setFilter] = useState<Stage | "all">("all");
  const [sel, setSel] = useState<number | null>(null);
  const [sheet, setSheet] = useState<{ p: Prospect; kind: "call" | "demo" | "after" } | null>(null);
  const [when, setWhen] = useState("");
  const [leadPhone, setLeadPhone] = useState("");
  const [toastMsg, setToastMsg] = useState("");
  const [grown, setGrown] = useState(false);
  const confettiRef = useRef<(() => void) | null>(null);
  const toastRef = useRef<((m: string) => void) | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [demo, setDemo] = useState<Demo | null>(null);
  const [smsForm, setSmsForm] = useState({ business_name: "", phone: "" });
  const [sending, setSending] = useState(false);
  const [siteUrl, setSiteUrl] = useState("");
  const [reading, setReading] = useState(false);
  const [draft, setDraft] = useState<DemoDraft | null>(null);
  const [demoPage, setDemoPage] = useState<DemoPage | null>(null);
  const seen = useRef<Set<string> | null>(null);

  const load = useCallback(() => api<Home>("/vendeur").then(setData).catch((e) => {
    if (e instanceof ApiError && e.status === 401) router.replace("/connexion?suite=/vendeur");
    else setError(errorMessage(e));
  }), [router]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { setGrown(false); setSel(null); const t = setTimeout(() => setGrown(true), 30); return () => clearTimeout(t); }, [view, data]);

  // Onglet Démo : rafraîchi toutes les 5 s ; une nouvelle réservation du salon démo déclenche les confettis.
  useEffect(() => {
    if (view !== "demo") { seen.current = null; return; }
    let alive = true;
    const tick = async () => {
      try {
        const d = await api<Demo>("/vendeur/demo");
        if (!alive) return;
        const ids = new Set(d.bookings.map((b) => b.id));
        if (seen.current && d.bookings.some((b) => !seen.current!.has(b.id))) { confettiRef.current?.(); toastRef.current?.("Nouvelle réservation dans le salon démo !"); }
        seen.current = ids;
        setDemo(d);
      } catch { /* réessai au prochain tour */ }
    };
    tick();
    const t = setInterval(tick, 5000);
    return () => { alive = false; clearInterval(t); };
  }, [view]);

  const toast = (m: string) => { setToastMsg(m); setTimeout(() => setToastMsg(""), 2400); };
  const confetti = () => {
    const c = canvas.current; if (!c) return;
    const x = c.getContext("2d"); if (!x) return;
    c.width = innerWidth; c.height = innerHeight;
    const P = Array.from({ length: 90 }, () => ({ x: innerWidth / 2, y: innerHeight * 0.6, vx: (Math.random() - 0.5) * 12, vy: -Math.random() * 14 - 4,
      c: ["#f39a2b", "#1fbf78", "#14213d", "#ffb85c"][Math.floor(Math.random() * 4)], r: Math.random() * 6 }));
    let f = 0;
    const tick = () => {
      x.clearRect(0, 0, c.width, c.height);
      P.forEach((p) => { p.x += p.vx; p.y += p.vy; p.vy += 0.45; p.r += 0.1; x.save(); x.translate(p.x, p.y); x.rotate(p.r); x.fillStyle = p.c; x.fillRect(-5, -3, 10, 6); x.restore(); });
      if (++f < 90) requestAnimationFrame(tick); else x.clearRect(0, 0, c.width, c.height);
    };
    tick();
  };
  confettiRef.current = confetti;
  toastRef.current = toast;
  const sendDemoSms = async () => {
    setSending(true);
    try {
      const r = await api<{ to: string }>("/vendeur/demo/sms", { method: "POST", body: { ...smsForm, page_code: demoPage?.code ?? null } });
      toast(`📩 SMS de démo envoyé au ${r.to}`);
      setSmsForm({ business_name: "", phone: "" });
      setDemo(await api<Demo>("/vendeur/demo"));
    } catch (e) { toast(errorMessage(e)); }
    setSending(false);
  };
  // SMS de démo depuis le téléphone du vendeur : même numéro que l'appel manqué, gratuit, ouvert dans son appli SMS.
  const demoNumber = smsForm.phone.replace(/[^\d+]/g, "");
  const demoNumberOk = /^(?:0[67]\d{8}|\+33[67]\d{8})$/.test(demoNumber);
  const demoLink = demoPage ? demoPage.url : `${demo?.booking_url ?? ""}?pour=${encodeURIComponent(smsForm.business_name.trim())}`;
  const demoText = demo?.booking_url ? `Bonjour ! ${smsForm.business_name.trim()} n'a pas pu décrocher. Réservez votre rendez-vous ici : `
    + `${demoLink}\n`
    + `(Démo Veanio : voici ce que reçoit votre cliente quand vous ratez son appel.)` : "";
  // Après un appel sans réponse : Veanio envoie lui-même le SMS de démo au pro (rien à valider dans l'appli SMS).
  const isMobile = (n: string | null) => /^(?:0[67]\d{8}|\+33[67]\d{8})$/.test((n ?? "").replace(/[^\d+]/g, ""));
  const missedLead = async (p: Prospect) => {
    try {
      await api("/vendeur/demo/sms", { method: "POST", body: { business_name: p.name.slice(0, 60), phone: p.phone } });
      await update(p, { status: "rappeler" }, `📩 Pas décroché : SMS de démo envoyé à ${p.name}`);
    } catch (e) { toast(errorMessage(e)); }
  };
  // Lead sans numéro : le vendeur le trouve (fiche Google), l'enregistre, et l'appel part aussitôt.
  const saveAndCall = async (p: Prospect) => {
    try {
      await api(`/vendeur/prospects/${p.id}`, { method: "PATCH", body: { phone: leadPhone } });
      const tel = leadPhone.replace(/[^\d+]/g, "");
      setSheet({ p: { ...p, phone: tel }, kind: "after" });
      setLeadPhone("");
      load();
      window.location.href = `tel:${tel}`;
    } catch (e) { toast(errorMessage(e)); }
  };
  // Démo personnalisée : lire le site du pro, corriger, puis créer sa page de démo.
  const readSite = async () => {
    setReading(true); setDemoPage(null);
    try { setDraft(await api<DemoDraft>("/vendeur/demo/pages/analyse", { method: "POST", body: { url: siteUrl.trim() } })); }
    catch (e) {
      toast(errorMessage(e));
      setDraft({ business_name: "", logo_url: null, color: null, address: null, source_url: siteUrl.trim() || null, services: [] });
    }
    setReading(false);
  };
  const setSvc = (i: number, patch: Partial<DemoService>) =>
    setDraft((d) => d && { ...d, services: d.services.map((s, k) => (k === i ? { ...s, ...patch } : s)) });
  const createDemoPage = async () => {
    if (!draft) return;
    setReading(true);
    try {
      const services = draft.services.filter((s) => s.name.trim().length >= 2).map((s) => ({ ...s, name: s.name.trim() }));
      const page = await api<DemoPage>("/vendeur/demo/pages", { method: "POST", body: { ...draft, business_name: draft.business_name.trim(), services } });
      setDemoPage(page); setDraft(null);
      setSmsForm((f) => ({ ...f, business_name: page.business_name }));
      toast("Démo personnalisée prête");
    } catch (e) { toast(errorMessage(e)); }
    setReading(false);
  };
  const update = async (p: Prospect, body: Record<string, unknown>, msg: string) => {
    try { await api(`/vendeur/prospects/${p.id}`, { method: "PATCH", body }); setSheet(null); toast(msg); await load(); return true; }
    catch (e) { toast(errorMessage(e)); return false; }
  };
  const copy = async (text: string, msg: string) => { try { await navigator.clipboard.writeText(text); toast(msg); } catch { toast("Copie impossible"); } };
  const share = async () => {
    if (!data) return;
    const text = `Testez Veanio gratuitement avec mon code ${data.seller.code} : ${data.seller.link}`;
    if (navigator.share) { try { await navigator.share({ title: "Veanio", text, url: data.seller.link }); } catch { /* annulé */ } }
    else copy(text, "Lien copié");
  };
  const logout = async () => { try { await api("/auth/logout", { method: "POST" }); } catch { /* redirection quand même */ } router.push("/connexion"); };

  if (error) return <div className="vd"><style>{CSS}</style><header><div className="wrap"><Logo /></div></header><main><div className="card">{error}</div></main></div>;
  if (!data) return <div className="vd"><style>{CSS}</style><header><div className="wrap"><Logo /></div></header><main><div className="card src">Chargement…</div></main></div>;

  const s = data.seller, t = data.totals;
  const stats = view === "today" || view === "week" || view === "month";
  const P = stats ? data.periods[view] : null;
  const bars = P ? (P.series.length ? P.series : [{ label: "Aujourd'hui", signups: P.signups, conversions: P.conversions, commission_cents: P.commission_cents }]) : [];
  const mx = Math.max(1, ...bars.map((b) => b.conversions));
  const stageCount = (st: Stage) => data.prospects.filter((p) => STAGE_OF[p.status] === st).length;
  const leads = data.prospects.filter((p) => STAGE_OF[p.status] && (filter === "all" || STAGE_OF[p.status] === filter));
  const pct = t.clients ? Math.round((t.paying / t.clients) * 100) : 0;
  const recent = data.commissions.filter((c) => c.status !== "annulee").slice(0, view === "today" ? 3 : 8);

  return (
    <div className="vd">
      <style>{CSS}</style>
      <header><div className="wrap">
        <div className="top"><Logo /><button type="button" className="beta" onClick={logout}>Déconnexion</button></div>
        <div className="hello">
          <div className="avatar">{s.first_name.charAt(0).toUpperCase()}</div>
          <div><h1>Bonjour {s.first_name}</h1><p>Commercial indépendant{s.sector ? ` · Secteur ${s.sector}` : ""}</p></div>
        </div>
        <div className="tabs">
          {TABS.map(([v, l]) => <button key={v} type="button" className={view === v ? "on" : ""} onClick={() => { setView(v); window.scrollTo({ top: 0, behavior: "smooth" }); }}>{l}</button>)}
        </div>
      </div></header>

      <main>
        {stats && P && (<>
          <section className="kpis">
            <div className="card kpi"><div className="lab">Ventes signées</div><div className="val"><Num n={P.conversions} /></div><div className="sub">1er mois payé par le client</div></div>
            <div className="card kpi big"><div className="lab">Commission gagnée</div><div className="val"><Num n={Math.round(P.commission_cents / 100)} euro /></div><div className="sub">80 € ou 120 € par client</div></div>
            <div className="card kpi"><div className="lab">Inscriptions</div><div className="val"><Num n={P.signups} /></div><div className="sub">avec votre code</div></div>
            <div className="card kpi"><div className="lab">Leads à traiter</div><div className="val"><Num n={stageCount("new") + stageCount("call")} /></div><div className="sub">{stageCount("demo")} démo{stageCount("demo") > 1 ? "s" : ""} prévue{stageCount("demo") > 1 ? "s" : ""}</div></div>
          </section>
          <section className="grid">
            <div className="card">
              <h2>{TITLES[view as "today"]}</h2>
              <div className="bars">
                {bars.map((b, i) => (
                  <button type="button" key={b.label} className={`bar${sel === i ? " sel" : ""}`} onClick={() => setSel(i)}>
                    <b>{b.conversions}</b><i style={{ height: grown && b.conversions ? (b.conversions / mx) * 130 : 4 }} /><small>{b.label}</small>
                  </button>
                ))}
              </div>
              <div className="src" style={{ marginTop: 8 }}>{sel === null ? "Touchez une barre pour le détail"
                : `${bars[sel].label} : ${bars[sel].conversions} vente${bars[sel].conversions > 1 ? "s" : ""} · ${bars[sel].signups} inscription${bars[sel].signups > 1 ? "s" : ""} · ${euros(bars[sel].commission_cents)}`}</div>
            </div>
            <div className="card">
              <h2>Mon code vendeur</h2>
              <div className="code">{s.code}</div>
              <div className="row2">
                <button type="button" className="btn ghost" onClick={() => copy(s.code, "Code copié")}>Copier</button>
                <button type="button" className="btn navy" onClick={share}>Partager mon lien</button>
              </div>
              <h2 style={{ marginTop: 18 }}>Clients abonnés</h2>
              <div className="goal"><i style={{ width: grown ? `${pct}%` : 0 }} /></div>
              <div className="row"><span>{t.paying} abonné{t.paying > 1 ? "s" : ""}</span><span>{t.clients} inscrit{t.clients > 1 ? "s" : ""}</span></div>
              <h2 style={{ marginTop: 18 }}>Pipeline</h2>
              <div className="pipe">
                <div><b><Num n={stageCount("new") + stageCount("call")} /></b><span>À contacter</span></div>
                <div><b><Num n={stageCount("demo")} /></b><span>Démo prévue</span></div>
                <div><b><Num n={t.paying} /></b><span>Abonnés</span></div>
              </div>
              <button type="button" className="btn or" style={{ width: "100%", marginTop: 12 }} onClick={() => setView("leads")}>Ouvrir mes leads →</button>
            </div>
          </section>
          <section className="card" style={{ marginTop: 12 }}>
            <h2>Dernières commissions</h2>
            {recent.length === 0 ? <p className="src">Pas encore de commission : elle arrive dès le premier mois payé par un client inscrit avec votre code.</p> : (
              <table><thead><tr><th>Client</th><th>Formule</th><th style={{ textAlign: "right" }}>Commission</th></tr></thead><tbody>
                {recent.map((c) => (
                  <tr key={c.id}><td><b>{c.tenant_name}</b><div className="src">Versement {c.installment}/2 · {day(c.earned_on)}</div></td>
                    <td><span className="tag">{c.plan_kind === "engagement_12m" ? "📅 1 an" : "🔓 Sans engagement"}</span></td>
                    <td className="c">+{euros(c.amount_cents)}</td></tr>
                ))}
              </tbody></table>
            )}
          </section>
        </>)}

        {view === "demo" && (<>
          {!demo ? <section className="card src">Chargement…</section> : !demo.exists ? (
            <section className="card"><h2>Démo en direct</h2><p className="src">Le salon de démonstration n&apos;est pas encore prêt : prévenez l&apos;équipe Veanio.</p></section>
          ) : (<>
            <section className="card" style={{ marginBottom: 12 }}>
              <h2>Démo à son image</h2>
              <p className="src">Collez le lien de son site ou de sa page de réservation : Veanio crée sa page de démo, à son nom, avec ses prestations et ses prix.</p>
              {!demoPage && !draft && (<>
                <input className="inp" type="url" inputMode="url" placeholder="https://son-salon.fr" value={siteUrl}
                  onChange={(e) => setSiteUrl(e.target.value)} aria-label="Lien de son site" />
                <button type="button" className="btn navy block" disabled={reading || siteUrl.trim().length < 6} onClick={readSite}>{reading ? "Lecture du site…" : "Lire son site"}</button>
                <button type="button" className="btn ghost block" onClick={() => setDraft({ business_name: "", logo_url: null, color: null, address: null, source_url: null, services: [] })}>Remplir à la main</button>
              </>)}
              {draft && (<>
                <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 10 }}>
                  {draft.logo_url && <img src={draft.logo_url} alt="" referrerPolicy="no-referrer" style={{ width: 48, height: 48, objectFit: "contain", borderRadius: 10, background: "#F4F6FA" }} />}
                  <input className="inp" style={{ marginTop: 0 }} placeholder="Nom de l'entreprise" maxLength={60} value={draft.business_name}
                    onChange={(e) => setDraft({ ...draft, business_name: e.target.value })} aria-label="Nom de l'entreprise" />
                  <input type="color" value={draft.color ?? "#0e203c"} onChange={(e) => setDraft({ ...draft, color: e.target.value })}
                    aria-label="Couleur" style={{ width: 48, height: 48, border: 0, background: "none", flex: "none" }} />
                </div>
                <input className="inp" placeholder="Adresse (facultatif)" maxLength={160} value={draft.address ?? ""}
                  onChange={(e) => setDraft({ ...draft, address: e.target.value || null })} aria-label="Adresse" />
                <p className="src" style={{ marginTop: 12 }}>{draft.services.length ? "Ses prestations (corrigez si besoin) :" : "Aucune prestation trouvée : ajoutez-en, sinon la démo affiche les prestations types."}</p>
                {draft.services.map((s, i) => (
                  <div key={i} style={{ display: "grid", gridTemplateColumns: "1fr 64px 72px 32px", gap: 6, marginTop: 6 }}>
                    <input className="inp" style={{ marginTop: 0, padding: 10, fontSize: 15 }} value={s.name} maxLength={60} aria-label="Prestation"
                      onChange={(e) => setSvc(i, { name: e.target.value })} />
                    <input className="inp" style={{ marginTop: 0, padding: 10, fontSize: 15 }} inputMode="numeric" placeholder="min" aria-label="Durée en minutes"
                      value={s.duration_min ?? ""} onChange={(e) => setSvc(i, { duration_min: Number(e.target.value.replace(/\D/g, "")) || null })} />
                    <input className="inp" style={{ marginTop: 0, padding: 10, fontSize: 15 }} inputMode="decimal" placeholder="€" aria-label="Prix en euros"
                      value={s.price_cents === null ? "" : String(s.price_cents / 100).replace(".", ",")}
                      onChange={(e) => { const v = parseFloat(e.target.value.replace(",", ".")); setSvc(i, { price_cents: Number.isFinite(v) ? Math.round(v * 100) : null }); }} />
                    <button type="button" className="btn ghost" style={{ padding: 0 }} aria-label="Retirer" onClick={() => setDraft({ ...draft, services: draft.services.filter((_, k) => k !== i) })}>×</button>
                  </div>
                ))}
                {draft.services.length < 8 && <button type="button" className="btn ghost block" onClick={() => setDraft({ ...draft, services: [...draft.services, { name: "", duration_min: 30, price_cents: null, price_from: false }] })}>+ Ajouter une prestation</button>}
                <button type="button" className="btn or block" disabled={reading || draft.business_name.trim().length < 2} onClick={createDemoPage}>{reading ? "Création…" : "Créer sa démo"}</button>
                <button type="button" className="btn ghost block" onClick={() => setDraft(null)}>Annuler</button>
              </>)}
              {demoPage && (<>
                <p style={{ marginTop: 10, fontWeight: 700 }}>Démo de {demoPage.business_name} prête, valable 7 jours.</p>
                <div className="row2" style={{ marginTop: 8 }}>
                  <a className="btn ghost" href={demoPage.url} target="_blank" rel="noreferrer">Ouvrir</a>
                  <button type="button" className="btn navy" onClick={() => copy(demoPage.url, "Lien copié")}>Copier le lien</button>
                </div>
                <p className="src" style={{ marginTop: 8 }}>Le SMS ci-dessous envoie maintenant cette démo.</p>
                <button type="button" className="btn ghost block" onClick={() => { setDemoPage(null); setSiteUrl(""); }}>Nouvelle démo</button>
              </>)}
            </section>
            {!demo.ready ? (
              <section className="card navycard"><div className="src">1 · Le pro appelle le salon démo</div>
                <p className="src" style={{ marginTop: 6 }}>Le numéro du salon démo arrive bientôt. En attendant, utilisez le SMS ci-dessous.</p></section>
            ) : <section className="card navycard">
              <div className="src">1 · Le pro appelle le salon démo</div>
              <div className="paybig" style={{ letterSpacing: 2 }}>{demo.number_display}</div>
              <p className="src" style={{ marginTop: 6 }}>Donnez ce numéro au pro et laissez-le appeler : personne ne décroche, il reçoit le SMS sur son téléphone et réserve tout seul. Sa réservation apparaît ci-dessous.</p>
              <div className="row2" style={{ marginTop: 14 }}>
                <button type="button" className="btn ghost" onClick={() => copy(demo.number_display ?? "", "Numéro copié")}>Copier</button>
                <a className="btn or" href={`sms:?body=${encodeURIComponent(`Appelez ce numéro, personne ne décrochera : ${demo.number_display}`)}`}>Lui envoyer le numéro</a>
              </div>
            </section>}
            <section className="card" style={{ marginTop: 12 }}>
              <h2>2 · Il n&apos;a pas décroché ? Envoyez-lui le SMS</h2>
              <p className="src">Vous l&apos;avez appelé sans réponse : il reçoit le SMS que sa cliente aurait reçu, à son nom, avec une page de réservation de démonstration. Envoyé depuis votre téléphone, il arrive du numéro qui vient de l&apos;appeler : comme pour sa cliente.</p>
              <input className="inp" placeholder="Nom de son entreprise (ex. Salon Léa)" maxLength={60} value={smsForm.business_name}
                onChange={(e) => setSmsForm({ ...smsForm, business_name: e.target.value })} aria-label="Nom de son entreprise" />
              <input className="inp" type="tel" inputMode="tel" placeholder="Son mobile (06 ou 07)" value={smsForm.phone}
                onChange={(e) => setSmsForm({ ...smsForm, phone: e.target.value })} aria-label="Son mobile" />
              <p className="src" style={{ marginTop: 10, whiteSpace: "pre-line", background: "#F4F6FA", borderRadius: 12, padding: 12 }}>
                {smsForm.business_name.trim().length >= 2 ? demoText : demo.sms_preview}
              </p>
              {smsForm.business_name.trim().length >= 2 && demoNumberOk
                ? <a className="btn or block" href={`sms:${demoNumber}?&body=${encodeURIComponent(demoText)}`}>Envoyer depuis mon téléphone (gratuit)</a>
                : <button type="button" className="btn or block" disabled>Envoyer depuis mon téléphone (gratuit)</button>}
              <button type="button" className="btn ghost block" disabled={sending || smsForm.business_name.trim().length < 2 || !demoNumberOk || demo.sms_left_today === 0}
                onClick={sendDemoSms}>{sending ? "Envoi…" : "Envoyer par Veanio"}</button>
              <p className="src" style={{ marginTop: 8 }}>Depuis votre téléphone : votre appli SMS s&apos;ouvre avec le message prêt, il ne reste qu&apos;à toucher Envoyer. Par Veanio : {demo.sms_left_today} restants aujourd&apos;hui, un seul par numéro.</p>
            </section>
            <section className="card" style={{ marginTop: 12 }}>
              <h2>3 · Ses réservations arrivent ici</h2>
              {demo.bookings.length === 0 ? <p className="src">Aucune réservation dans les 2 dernières heures. Cette liste se met à jour toute seule.</p>
                : demo.bookings.map((b) => (
                  <div className="lead" key={b.id}>
                    <div><b>{b.first_name ?? "Client"}{b.phone_end ? ` · •• ${b.phone_end}` : ""}</b>
                      <div className="src">{b.service ?? "Rendez-vous"}{b.starts_at ? ` · ${new Date(b.starts_at).toLocaleString("fr-FR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : ""}</div></div>
                    <span className="st won">Réservé ✓</span>
                  </div>
                ))}
              {demo.booking_url && <a className="btn ghost block" href={demo.booking_url} target="_blank" rel="noreferrer">Ouvrir la page de réservation démo</a>}
              <p className="src" style={{ marginTop: 8 }}>Les informations des prospects sont effacées du salon démo après 24 h.</p>
            </section>
          </>)}
        </>)}

        {view === "leads" && (
          <section className="card">
            <h2>Mes leads</h2>
            <div className="filters">
              {([["all", "Tous"], ["new", "À contacter"], ["call", "Appelés"], ["demo", "Démo"], ["won", "Signés"]] as [Stage | "all", string][]).map(([f, l]) => (
                <button type="button" key={f} className={filter === f ? "on" : ""} onClick={() => setFilter(f)}>{l}</button>
              ))}
            </div>
            {leads.length === 0 ? <p className="src">{data.prospects.length ? "Aucun lead ici." : "Aucun lead attribué pour l'instant : votre responsable vous en confie depuis le back-office."}</p>
              : leads.map((p) => {
                const st = STAGE_OF[p.status] as Stage;
                return (
                  <div className="lead" key={p.id}>
                    <div><b>{p.name}</b><div className="src">{[p.trade, p.city].filter(Boolean).join(" · ")}{p.next_action_at ? ` · ${day(p.next_action_at)}` : ""}</div><span className={`st ${STAGE[st][1]}`}>{STAGE[st][0]}</span></div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 6, alignItems: "flex-end" }}>{(st === "new" || st === "call") && p.phone
                      ? <a className="btn or" href={`tel:${p.phone.replace(/[^\d+]/g, "")}`} onClick={() => setSheet({ p, kind: "after" })}>📞 Appeler</a> : null}
                      {st === "new" ? (!p.phone && <button type="button" className="btn ghost" onClick={() => setSheet({ p, kind: "call" })}>📞 Appeler</button>)
                      : st === "call" ? <button type="button" className="btn ghost" onClick={() => { setWhen(""); setSheet({ p, kind: "demo" }); }}>📅 Démo</button>
                      : st === "demo" ? <button type="button" className="btn green" onClick={async () => {
                          if (await update(p, { status: "signe" }, `${p.name} signé ! Il saisit le code ${s.code} à l'inscription`)) confetti();
                        }}>✅ Signé</button>
                      : <span className="ok">Code {s.code}</span>}</div>
                  </div>
                );
              })}
          </section>
        )}

        {view === "clients" && (
          <section className="card">
            <h2>Mes clients ({t.clients})</h2>
            {data.clients.length === 0 ? <p className="src">Aucun client pour l&apos;instant. Partagez votre code {s.code} pour démarrer.</p>
              : data.clients.map((c) => (
                <div className="lead" key={c.tenant_id}>
                  <div><b>{c.name}</b><div className="src">{VERT[c.vertical] ?? c.vertical}{c.city ? ` · ${c.city}` : ""} · inscrit le {day(c.attributed_at)}</div>
                    <span className={`st ${STATE[c.state][1]}`}>{STATE[c.state][0]}{c.state === "essai" && c.trial_ends_at ? ` jusqu'au ${day(c.trial_ends_at)}` : ""}</span></div>
                  <div style={{ textAlign: "right" }}><b>{euros(c.earned_cents)}</b><div className="src">{c.expected_cents ? `sur ${euros(c.expected_cents)}` : ""}</div><div className="src">{plan(c.plan_kind)}</div></div>
                </div>
              ))}
          </section>
        )}

        {view === "pay" && (<>
          <section className="card navycard">
            <div className="src">À recevoir</div>
            <div className="paybig"><Num n={Math.round(t.to_pay_cents / 100)} euro /></div>
            <div className="src">Déjà versé : {euros(t.paid_cents)} · À venir : {euros(t.upcoming_cents)}</div>
          </section>
          <section className="card" style={{ marginTop: 12 }}>
            <h2>Historique</h2>
            {data.commissions.length === 0 ? <p className="src">Aucune commission pour l&apos;instant.</p>
              : data.commissions.map((c) => {
                const future = new Date(c.earned_on) > new Date();
                return (
                  <div className="pay" key={c.id}>
                    <div><b>{c.tenant_name}</b><div className="src">Versement {c.installment}/2 · {plan(c.plan_kind)} · {day(c.earned_on)}</div></div>
                    <div style={{ textAlign: "right" }}><b>{euros(c.amount_cents)}</b>
                      {c.status === "versee" ? <div className="ok">Versé ✓</div> : c.status === "annulee" ? <div className="src">Annulé</div>
                        : future ? <div className="src">À venir</div> : <div className="wait">En attente</div>}</div>
                  </div>
                );
              })}
          </section>
        </>)}
        <p className="note">Commission sur les mois payés : 40 € + 40 € sans engagement, 60 € + 60 € avec engagement d&apos;un an.</p>
      </main>

      {sheet && (
        <div className="modal" onClick={(e) => { if (e.target === e.currentTarget) setSheet(null); }}>
          <div className="sheet">
            {sheet.kind === "after" ? (<>
              <h2>📞 Appel à {sheet.p.name}</h2>
              <p className="src">{sheet.p.phone} · {[sheet.p.trade, sheet.p.city].filter(Boolean).join(" · ")}</p>
              {isMobile(sheet.p.phone)
                ? <button type="button" className="btn or block" onClick={() => missedLead(sheet.p)}>Il n&apos;a pas décroché : Veanio lui envoie le SMS</button>
                : <p className="src" style={{ marginTop: 10 }}>Numéro fixe : pas de SMS possible. Rappelez-le plus tard, ou demandez son mobile.</p>}
              <button type="button" className="btn navy block" onClick={() => update(sheet.p, { status: "rappeler" }, "📞 Appel noté")}>On a parlé</button>
              <button type="button" className="btn green block" onClick={() => { setWhen(""); setSheet({ p: sheet.p, kind: "demo" }); }}>📅 Il veut une démo</button>
              <button type="button" className="btn ghost block" onClick={() => update(sheet.p, { status: "refus" }, "Lead classé : pas intéressé")}>Pas intéressé</button>
            </>) : sheet.kind === "call" ? (<>
              <h2>📞 Appeler {sheet.p.name}</h2>
              <p className="src">{[sheet.p.trade, sheet.p.city].filter(Boolean).join(" · ")}</p>
              {!sheet.p.phone && (<>
                <p style={{ fontSize: 14, marginTop: 10 }}>Ce lead n&apos;a pas encore de numéro : trouvez-le sur sa fiche Google, puis enregistrez-le.</p>
                <a className="btn ghost block" target="_blank" rel="noreferrer"
                  href={`https://www.google.com/search?q=${encodeURIComponent([sheet.p.name, sheet.p.city, "téléphone"].filter(Boolean).join(" "))}`}>🔎 Chercher son numéro sur Google</a>
                <input className="inp" type="tel" inputMode="tel" placeholder="Numéro trouvé (ex. 06 12 34 56 78)" value={leadPhone}
                  onChange={(e) => setLeadPhone(e.target.value)} aria-label="Numéro du lead" />
                <button type="button" className="btn or block" disabled={leadPhone.replace(/\D/g, "").length < 10} onClick={() => saveAndCall(sheet.p)}>Enregistrer et appeler</button>
              </>)}
              <p style={{ fontSize: 14 }}>Accroche : « Bonjour, combien d&apos;appels manquez-vous pendant vos rendez-vous ? Avec Veanio, chacun reçoit un SMS pour réserver tout seul. »</p>
              {sheet.p.phone && <a className="btn or block" href={`tel:${sheet.p.phone}`}>Composer le {sheet.p.phone}</a>}
              <button type="button" className="btn navy block" onClick={() => update(sheet.p, { status: "rappeler" }, "📞 Appel noté")}>Appel passé</button>
              <button type="button" className="btn ghost block" onClick={() => update(sheet.p, { status: "refus" }, "Lead classé : pas intéressé")}>Pas intéressé</button>
            </>) : (<>
              <h2>📅 Planifier une démo</h2>
              <p className="src">{sheet.p.name}</p>
              <input type="date" className="inp" value={when} onChange={(e) => setWhen(e.target.value)} aria-label="Date de la démo" />
              <button type="button" className="btn navy block" disabled={!when}
                onClick={() => update(sheet.p, { status: "interesse", next_action_at: when }, `📅 Démo planifiée le ${day(when)}`)}>Valider la démo</button>
            </>)}
            <button type="button" className="btn ghost block" onClick={() => setSheet(null)}>Annuler</button>
          </div>
        </div>
      )}
      <div className={`toast${toastMsg ? " show" : ""}`}>{toastMsg}</div>
      <canvas ref={canvas} className="confetti" />
    </div>
  );
}

function Logo() {
  return (
    <div className="logo">
      <svg viewBox="0 0 40 40" aria-hidden><circle cx="26" cy="11" r="7" fill="none" stroke="#fff" strokeWidth="4" /><path d="M22 17 C 20 26, 14 29, 10 31" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" /><circle cx="9" cy="32" r="4" fill="#f39a2b" /></svg>
      VEANIO
    </div>
  );
}

const CSS = `
.vd{--navy:#14213d;--navy2:#1d2d52;--orange:#f39a2b;--orange2:#ffb85c;--bg:#f4f5f9;--card:#fff;--txt:#1b2236;--mut:#6b7390;--green:#1fbf78;--line:#e6e8f0;
  min-height:100dvh;background:var(--bg);color:var(--txt);font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
.vd *{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
.vd header{background:linear-gradient(135deg,var(--navy),var(--navy2));color:#fff;padding:18px 18px 70px}
.vd .wrap{max-width:960px;margin:0 auto}
.vd .top{display:flex;align-items:center;justify-content:space-between}
.vd .logo{display:flex;align-items:center;gap:10px;font-weight:800;letter-spacing:2px}.vd .logo svg{width:34px;height:34px}
.vd .beta{background:rgba(243,154,43,.18);color:var(--orange2);border:1px solid rgba(243,154,43,.5);font-size:12px;padding:4px 10px;border-radius:999px;font-weight:600;cursor:pointer}
.vd .hello{margin-top:18px;display:flex;align-items:center;gap:14px}
.vd .avatar{width:52px;height:52px;border-radius:50%;background:var(--orange);display:grid;place-items:center;font-weight:800;color:var(--navy);font-size:20px}
.vd .hello h1{margin:0;font-size:22px;font-weight:700}.vd .hello p{margin:2px 0 0;color:#c9d0e6;font-size:14px}
.vd .tabs{margin-top:14px;display:flex;gap:8px;overflow-x:auto;scrollbar-width:none}.vd .tabs::-webkit-scrollbar{display:none}
.vd .tabs button{border:0;padding:8px 14px;border-radius:999px;background:rgba(255,255,255,.1);color:#fff;font-size:13px;white-space:nowrap;cursor:pointer}
.vd .tabs button.on{background:#fff;color:var(--navy);font-weight:700}
.vd main{max-width:960px;margin:-50px auto 0;padding:0 14px 40px}
.vd .kpis{display:grid;grid-template-columns:repeat(2,1fr);gap:12px}@media(min-width:760px){.vd .kpis{grid-template-columns:repeat(4,1fr)}}
.vd .card{background:var(--card);border-radius:18px;padding:16px;box-shadow:0 6px 24px rgba(20,33,61,.08)}
.vd .kpi .lab{font-size:13px;color:var(--mut)}.vd .kpi .val{font-size:30px;font-weight:800;margin-top:6px}.vd .kpi .sub{font-size:12px;margin-top:4px;color:var(--green);font-weight:600}
.vd .kpi.big{background:linear-gradient(135deg,var(--orange),#ff7a3a);color:#fff}.vd .kpi.big .lab,.vd .kpi.big .sub{color:#fff}
.vd .grid{display:grid;gap:12px;margin-top:12px}@media(min-width:760px){.vd .grid{grid-template-columns:1.4fr 1fr}}
.vd h2{font-size:16px;font-weight:700;margin:0 0 12px}
.vd .bars{display:flex;align-items:flex-end;gap:10px;height:170px;padding-top:10px}
.vd .bar{flex:1;display:flex;flex-direction:column;align-items:center;gap:6px;cursor:pointer;border:0;background:none;padding:0;color:inherit}
.vd .bar i{display:block;width:100%;max-width:38px;border-radius:10px 10px 4px 4px;background:linear-gradient(180deg,var(--orange2),var(--orange));height:4px;transition:height .6s cubic-bezier(.2,.8,.2,1)}
.vd .bar.sel i{background:linear-gradient(180deg,#5b7cff,var(--navy))}
.vd .bar b{font-size:13px}.vd .bar small{font-size:12px;color:var(--mut)}
.vd .code{font-size:30px;font-weight:800;letter-spacing:3px;color:var(--navy);background:var(--bg);border:2px dashed var(--orange);border-radius:14px;text-align:center;padding:10px}
.vd .row2{display:grid;grid-template-columns:1fr 1.4fr;gap:8px;margin-top:10px}
.vd .goal{height:14px;background:var(--line);border-radius:999px;overflow:hidden;margin:10px 0 6px}.vd .goal i{display:block;height:100%;background:linear-gradient(90deg,var(--green),#6ee7a8);transition:width .8s}
.vd .row{display:flex;justify-content:space-between;font-size:13px;color:var(--mut)}
.vd .pipe{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;text-align:center}
.vd .pipe div{background:var(--bg);border-radius:12px;padding:10px 4px}.vd .pipe b{display:block;font-size:22px}.vd .pipe span{font-size:12px;color:var(--mut)}
.vd table{width:100%;border-collapse:collapse;font-size:14px}.vd th{text-align:left;font-size:12px;color:var(--mut);font-weight:600;padding:6px 4px;border-bottom:1px solid var(--line)}
.vd td{padding:10px 4px;border-bottom:1px solid var(--line)}.vd td.c{text-align:right;font-weight:700;color:var(--green)}
.vd .tag{font-size:11px;padding:3px 8px;border-radius:999px;background:#eef1fb;color:var(--navy);font-weight:600;white-space:nowrap}
.vd .src{font-size:12px;color:var(--mut)}
.vd .btn{border:0;border-radius:12px;padding:10px 14px;font-weight:700;font-size:13px;cursor:pointer;text-align:center;text-decoration:none;display:inline-block}
.vd .btn:disabled{opacity:.5}.vd .btn.block{display:block;width:100%;margin-top:10px}
.vd .btn.navy{background:var(--navy);color:#fff}.vd .btn.ghost{background:#eef1fb;color:var(--navy)}.vd .btn.green{background:var(--green);color:#fff}.vd .btn.or{background:var(--orange);color:#fff}
.vd .lead,.vd .pay{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px 0;border-bottom:1px solid var(--line)}
.vd .st{display:inline-block;margin-top:4px;font-size:11px;font-weight:700;padding:3px 8px;border-radius:999px}
.vd .st.new{background:#eef1fb;color:var(--navy)}.vd .st.call{background:#fff4e5;color:#b56a00}.vd .st.demo{background:#e8f0ff;color:#2a56d6}.vd .st.won{background:#e6f8ef;color:#0f8a52}
.vd .filters{display:flex;gap:6px;margin-bottom:8px;flex-wrap:wrap}.vd .filters button{border:1px solid var(--line);background:#fff;border-radius:999px;padding:6px 12px;font-size:12px;cursor:pointer;color:var(--txt)}
.vd .filters button.on{background:var(--navy);color:#fff;border-color:var(--navy)}
.vd .ok{color:var(--green);font-weight:700;font-size:12px}.vd .wait{color:#b56a00;font-weight:700;font-size:12px}
.vd .navycard{background:linear-gradient(135deg,var(--navy),var(--navy2));color:#fff}.vd .navycard .src{color:#c9d0e6}
.vd .paybig{font-size:34px;font-weight:800;margin:4px 0}
.vd .inp{width:100%;border:1px solid var(--line);border-radius:12px;padding:12px;font-size:16px;margin-top:6px}
.vd .toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%) translateY(160px);background:var(--navy);color:#fff;padding:14px 18px;border-radius:14px;font-weight:700;box-shadow:0 10px 30px rgba(0,0,0,.25);transition:transform .35s;z-index:9;max-width:90vw;text-align:center;visibility:hidden}
.vd .toast.show{transform:translateX(-50%) translateY(0);visibility:visible}
.vd .modal{position:fixed;inset:0;background:rgba(10,15,30,.55);display:flex;align-items:flex-end;justify-content:center;z-index:8}
.vd .sheet{background:#fff;width:100%;max-width:520px;border-radius:22px 22px 0 0;padding:20px}
.vd .note{text-align:center;color:var(--mut);font-size:11px;margin-top:18px}
.vd .confetti{position:fixed;inset:0;pointer-events:none;z-index:10;width:100%;height:100%}
`;
