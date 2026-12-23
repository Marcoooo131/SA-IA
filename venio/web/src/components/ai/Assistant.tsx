"use client";
// Veanio AI : questions toutes prêtes (sans IA) et conversation. Une action préparée attend toujours une confirmation.
import { ArrowUp, CalendarClock, CalendarDays, Check, ChevronRight, HeartHandshake, Inbox, Sparkles, TrendingUp, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useMe } from "@/components/AppShell";
import { PageSkeleton } from "@/components/motion";
import { Alert, Button, Card, ConfirmDialog, cx, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

type Status = { available: boolean; enabled: boolean; can_enable: boolean; used: number; limit: number; numbers: boolean };
type Row = { title: string; sub: string; href: string | null };
type Action = { id: string; summary: string; state?: "busy" | "done" | "cancelled" | "failed"; href?: string | null; error?: string };
type Turn = { role: "user" | "assistant"; text: string; rows?: Row[]; actions?: Action[]; error?: boolean };
const QUICK = [["aujourdhui", "Mes rendez-vous du jour", CalendarDays], ["demain", "Et demain ?", CalendarClock], ["a_traiter", "Qui attend une réponse ?", Inbox], ["relances", "Qui n'est pas revenu ?", HeartHandshake], ["creneaux", "Mes créneaux libres", CalendarClock], ["chiffres", "Mes 30 derniers jours", TrendingUp]] as const;

export function Assistant() {
  const me = useMe(), toast = useToast();
  const [s, setS] = useState<Status | null>(null);
  const [error, setError] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const load = () => api<Status>("/assistant").then(setS).catch((e) => setError(errorMessage(e)));
  useEffect(() => { load(); }, []);
  useEffect(() => { if (turns.length) end.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [turns.length, busy]);
  const chat = !!s?.available && s.enabled;

  const quick = async (key: string, label: string) => {
    if (busy) return;
    setBusy(true); setTurns((t) => [...t, { role: "user", text: label }]);
    try { const r = await api<{ text: string; rows: Row[] }>("/assistant/quick", { method: "POST", body: { key } }); setTurns((t) => [...t, { role: "assistant", ...r }]); }
    catch (e) { setTurns((t) => [...t, { role: "assistant", text: errorMessage(e), error: true }]); }
    setBusy(false);
  };
  const ask = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const q = text.trim();
    if (!q || busy) return;
    const next: Turn[] = [...turns, { role: "user", text: q }];
    setTurns(next); setText(""); setBusy(true);
    try {
      // Les derniers échanges seulement ; la conversation doit commencer par une question.
      const history = next.filter((t) => !t.error).slice(-11).map(({ role, text: x, rows }) => ({ role, text: (rows?.length ? `${x} ${rows.map((r) => r.title).join(" ; ")}` : x).slice(0, 2000) }));
      while (history[0]?.role !== "user") history.shift();
      const r = await api<{ text: string; actions: Action[] }>("/assistant/ask", { method: "POST", body: { turns: history } });
      setTurns((t) => [...t, { role: "assistant", ...r }]);
      setS((x) => x && { ...x, used: x.used + 1 });
    } catch (err) { setTurns((t) => [...t, { role: "assistant", text: errorMessage(err), error: true }]); }
    setBusy(false);
  };
  const decide = async (a: Action, ok: boolean) => {
    const set = (p: Partial<Action>) => setTurns((ts) => ts.map((t) => ({ ...t, actions: t.actions?.map((x) => (x.id === a.id ? { ...x, ...p } : x)) })));
    set({ state: "busy" });
    try { const r = await api<{ href?: string | null }>(`/assistant/actions/${a.id}/${ok ? "confirm" : "cancel"}`, { method: "POST" }); set({ state: ok ? "done" : "cancelled", href: r.href }); if (ok) toast("C'est fait"); }
    catch (e) { set({ state: "failed", error: errorMessage(e) }); }
  };
  const enable = async (on: boolean) => { try { await api("/assistant/settings", { method: "PUT", body: { enabled: on } }); await load(); toast(on ? "Assistant activé" : "Assistant désactivé"); } catch (e) { toast(errorMessage(e), "error"); } setAsking(false); };

  if (error) return <Alert>{error}</Alert>;
  if (!s) return <PageSkeleton rows={4} />;
  const buttons = QUICK.filter(([k]) => k !== "chiffres" || s.numbers);
  return (
    <div className="mx-auto flex min-h-[calc(100dvh-12rem)] max-w-3xl flex-col gap-5">
      <div className="flex items-start justify-between gap-3"><div><h1 className="text-2xl font-semibold tracking-tight">Assistant</h1><p className="mt-1 text-ink-muted">{turns.length ? "Il lit votre agenda et vos fiches. Il ne fait rien sans votre accord." : `Bonjour ${me.user.full_name.split(" ")[0]}, que voulez-vous savoir ?`}</p></div>
        {turns.length > 0 && <Button size="sm" variant="ghost" onClick={() => setTurns([])}>Effacer</Button>}</div>

      {turns.length === 0 && (
        <ul className="stagger grid gap-2.5 sm:grid-cols-2">{buttons.map(([k, l, Icon]) => (
          <li key={k}><button type="button" onClick={() => quick(k, l)} className="press-soft flex min-h-16 w-full items-center gap-3 rounded-card bg-surface px-4 py-3 text-left font-medium shadow-card"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-signal-soft text-signal-strong"><Icon aria-hidden className="h-[18px] w-[18px]" strokeWidth={1.9} /></span>{l}</button></li>))}</ul>)}

      <ol aria-live="polite" className="flex-1 space-y-4">{turns.map((t, i) => (
        <li key={i} className={cx("flex", t.role === "user" ? "justify-end" : "justify-start")}>
          {t.role === "user" ? <p className="max-w-[85%] rounded-card bg-ink px-4 py-2.5 text-white">{t.text}</p> : (
            <div className="fade-in w-full max-w-[95%] space-y-3">
              <p className={cx("whitespace-pre-line", t.error && "text-danger")}>{t.text}</p>
              {!!t.rows?.length && <ul className="divide-y divide-line overflow-hidden rounded-card bg-surface shadow-card">{t.rows.map((r, k) => { const inner = <><span className="min-w-0 flex-1"><span className="block truncate font-medium">{r.title}</span>{r.sub && <span className="line-clamp-2 text-sm text-ink-muted">{r.sub}</span>}</span>{r.href && <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-ink-subtle" />}</>;
                return <li key={k}>{r.href ? <Link href={r.href} className="flex items-center gap-3 px-4 py-3 hover:bg-sunken/70">{inner}</Link> : <div className="flex px-4 py-3">{inner}</div>}</li>; })}</ul>}
              {t.actions?.map((a) => (
                <Card key={a.id} className="border border-signal/40">
                  <p className="text-sm font-semibold">{a.state === "done" ? "Fait" : a.state === "cancelled" ? "Abandonné" : a.state === "failed" ? "Pas fait" : "À confirmer"}</p>
                  <p className="mt-1 whitespace-pre-line text-sm">{a.summary}</p>
                  {a.error && <Alert className="mt-3">{a.error}</Alert>}
                  {(!a.state || a.state === "busy") && <div className="mt-3 flex gap-2"><Button size="sm" loading={a.state === "busy"} icon={<Check className="h-4 w-4" />} onClick={() => decide(a, true)}>Confirmer</Button><Button size="sm" variant="secondary" disabled={a.state === "busy"} icon={<X className="h-4 w-4" />} onClick={() => decide(a, false)}>Non merci</Button></div>}
                  {a.state === "done" && a.href && <Link href={a.href} className="mt-2 inline-block text-sm font-medium underline underline-offset-2">Voir</Link>}
                </Card>))}
            </div>)}
        </li>))}
        {busy && <li className="flex items-center gap-2 text-sm text-ink-muted"><Sparkles aria-hidden className="h-4 w-4 animate-pulse text-signal-strong" />Je regarde…</li>}
      </ol>
      <div ref={end} />

      {turns.length > 0 && <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0">{buttons.map(([k, l]) => <button key={k} type="button" disabled={busy} onClick={() => quick(k, l)} className="press min-h-9 shrink-0 whitespace-nowrap rounded-full border border-line-strong bg-surface px-3.5 text-sm font-medium disabled:opacity-50">{l}</button>)}</div>}
      {chat ? (
        <form onSubmit={ask} className="sticky bottom-[calc(var(--tabbar,0px)+0.75rem)] flex items-end gap-2 rounded-frame border border-line bg-surface p-2 shadow-float">
          <textarea rows={1} value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(); } }} aria-label="Votre question" placeholder="Ex. Propose un créneau à Nora la semaine prochaine" className="max-h-32 min-h-11 flex-1 resize-none bg-transparent px-3 py-2.5 !outline-none placeholder:text-ink-subtle" />
          <button type="submit" disabled={!text.trim() || busy} aria-label="Envoyer" className="press grid h-11 w-11 place-items-center rounded-full bg-ink text-white disabled:opacity-40"><ArrowUp aria-hidden className="h-5 w-5" /></button>
        </form>
      ) : s.available ? (
        <Card className="space-y-3"><p className="font-semibold">Posez vos propres questions</p><p className="text-sm text-ink-muted">L&apos;assistant peut chercher un client, trouver un créneau, préparer un message ou un rendez-vous. Il attend toujours votre confirmation.</p>{s.can_enable ? <Button onClick={() => setAsking(true)}>Activer l&apos;assistant</Button> : <p className="text-sm">Demandez au propriétaire de l&apos;activer.</p>}</Card>
      ) : <p className="text-center text-sm text-ink-muted">Bientôt : vous pourrez aussi écrire vos propres questions.</p>}
      {chat && <p className="text-center text-xs text-ink-muted">{s.used} question{s.used > 1 && "s"} sur {s.limit} ce mois-ci. Les réponses peuvent contenir des erreurs, vérifiez avant de confirmer.{s.can_enable && <> <button type="button" className="underline" onClick={() => enable(false)}>Désactiver</button></>}</p>}
      <ConfirmDialog open={asking} safe title="Activer l'assistant ?" confirmLabel="Activer" onCancel={() => setAsking(false)} onConfirm={() => enable(true)}>
        Vos questions, les prénoms de vos clients avec l&apos;initiale du nom, et vos horaires sont traités par Anthropic, une société américaine. Les numéros de téléphone, les adresses e-mail et vos notes privées ne lui sont pas transmis, sauf si vous les écrivez vous-même dans une question. Vous pouvez désactiver l&apos;assistant à tout moment.
      </ConfirmDialog>
    </div>
  );
}
