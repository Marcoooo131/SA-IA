"use client";
// Conversation de l'assistant, commune à la page et au panneau. Une action préparée attend toujours une confirmation.
import { ArrowUp, CalendarClock, CalendarDays, Check, ChevronRight, HeartHandshake, Inbox, MessageSquareText, Mic, Phone, Route, Sparkles, Sun, TrendingUp, UserRound, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Alert, Button, Card, cx, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { announce } from "@/lib/veanio";
import { bothOf, yesNo } from "@/lib/voice";

export type AssistantStatus = { available: boolean; enabled: boolean; can_enable: boolean; used: number; limit: number; numbers: boolean };
export type AssistantClient = { id: string; name: string };
export type Row = { title: string; sub: string; href: string | null };
export type Action = { id: string; summary: string; path?: string; state?: "pending" | "busy" | "done" | "cancelled" | "failed" | "expired"; href?: string | null; error?: string };
export type Turn = { role: "user" | "assistant"; text: string; rows?: Row[]; actions?: Action[]; suggestions?: string[]; speech?: string; context?: Record<string, unknown>; go?: string; dropped?: string[]; error?: boolean; model?: { name: string | null; place: string | null; why: string } };
export type Past = { id: string; question: string; at: string; text: string; rows?: Row[]; actions?: Action[] };
type Quick = readonly [string, string, LucideIcon];

const ALL: Record<string, Quick> = {
  brief: ["brief", "Fais-moi mon brief", Sun], organiser: ["organiser", "Organise ma journée", Route],
  aujourdhui: ["aujourdhui", "Mes rendez-vous du jour", CalendarDays], demain: ["demain", "Et demain ?", CalendarClock], a_traiter: ["a_traiter", "Qui attend une réponse ?", Inbox],
  relances: ["relances", "Qui n'est pas revenu ?", HeartHandshake], creneaux: ["creneaux", "Mes créneaux libres", CalendarClock], chiffres: ["chiffres", "Mes 30 derniers jours", TrendingUp],
};
const CLIENT: Quick[] = [["client_resume", "Que dois-je savoir ?", UserRound], ["client_creneaux", "Quel créneau lui proposer ?", CalendarClock], ["client_message", "Prépare-lui un message", MessageSquareText]];
/** Les questions utiles à l'écran ouvert passent en premier. */
const FIRST: [string, string[]][] = [["/app/agenda", ["creneaux", "demain", "aujourdhui"]], ["/app/messages", ["a_traiter"]], ["/app/appels", ["a_traiter"]], ["/app/clients", ["relances", "a_traiter"]], ["/app/campagnes", ["relances", "chiffres"]],
  ["/app/employes", ["aujourdhui", "chiffres"]], ["/app/etablissements", ["chiffres"]], ["/app/parametres", ["creneaux"]]];
export function quickFor(path: string, client: AssistantClient | null | undefined, numbers: boolean): Quick[] {
  if (client) return CLIENT;
  const first = FIRST.find(([p]) => path.startsWith(p))?.[1] ?? [];
  return [...first, ...Object.keys(ALL).filter((k) => !first.includes(k))].filter((k) => k !== "chiffres" || numbers).map((k) => ALL[k]);
}

/** Une seule conversation pour tout l'espace : commencée dans la petite icône, elle continue sur la page de l'assistant et en plein écran. */
export const TalkContext = createContext<Talk | null>(null);
export function useTalk(): Talk {
  const shared = useContext(TalkContext), own = useConversation(null, !!shared);
  return shared ?? own;
}

export function useConversation(client?: AssistantClient | null, off = false) {
  const toast = useToast(), router = useRouter();
  const [status, setStatus] = useState<AssistantStatus | null>(null);
  const [error, setError] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api<AssistantStatus>("/assistant").then(setStatus).catch((e) => setError(errorMessage(e))), []);
  useEffect(() => { if (!off) load(); }, [load, off]);

  /** Ajoute la question, puis la réponse, et rend celle-ci pour qu'elle puisse aussi être dite à voix haute. */
  const run = async (label: string, call: (next: Turn[]) => Promise<Omit<Turn, "role">>): Promise<Turn | null> => {
    if (busy) return null;
    const next: Turn[] = [...turns.map((t) => ({ ...t, suggestions: undefined })), { role: "user", text: label }];
    setTurns(next); setBusy(true);
    let turn: Turn;
    try { turn = { role: "assistant", ...await call(next) }; } catch (e) { turn = { role: "assistant", text: errorMessage(e), error: true }; }
    // « Non, plutôt 15h », « laisse tomber » : la carte d'avant est retirée par le serveur, son bouton aussi.
    const gone = turn.dropped ?? [];
    setTurns((t) => [...(gone.length ? t.map((x) => ({ ...x, actions: x.actions?.map((a) => (gone.includes(a.id) && isOpen(a) ? { ...a, state: "cancelled" as const } : a)) })) : t), turn]); setBusy(false);
    if (turn.go) router.push(turn.go);   // « Ouvre mes avis » : l'adresse vient du serveur, toujours une page de l'espace
    else if (!turn.error) announce();   // une tâche notée, un brief relu : l'écran ouvert suit
    return turn;
  };
  const quick = (key: string, label: string) => key === "organiser" ? ask(label) : run(label, () => api("/assistant/quick", { method: "POST", body: { key, client_id: client?.id ?? null } }));
  const ask = (q: string) => run(q, async (next) => {
    // Les derniers échanges seulement ; la conversation doit commencer par une question.
    const history = next.filter((t) => !t.error).slice(-11).map(({ role, text, rows }) => ({ role, text: (rows?.length ? `${text} ${rows.map((r) => r.title).join(" ; ")}` : text).slice(0, 2000) }));
    while (history[0]?.role !== "user") history.shift();
    // Ce dont on parlait (client, rendez-vous, heures proposées) repart avec la question : « le premier », « annule-le ».
    const context = [...turns].reverse().find((t) => t.role === "assistant" && !t.error)?.context ?? null;
    const r = await api<Omit<Turn, "role">>("/assistant/ask", { method: "POST", body: { turns: history, client_id: client?.id ?? null, context } });
    if (status?.available && status.enabled) setStatus((x) => x && { ...x, used: x.used + 1 });
    return r;
  });
  /** Une carte décidée ailleurs (l'onglet Missions) ne reste pas « à confirmer » ici. */
  const mark = (id: string, p: Partial<Action>) => setTurns((ts) => ts.map((t) => ({ ...t, actions: t.actions?.map((x) => (x.id === id ? { ...x, ...p } : x)) })));
  /** Rend un message si l'action n'a pas pu se faire, sinon rien. */
  const decide = async (a: Action, ok: boolean, quiet = false): Promise<string | null> => {
    const set = (p: Partial<Action>) => mark(a.id, p);
    set({ state: "busy" });
    try { const r = await api<{ href?: string | null }>(`/assistant/${a.path ?? `actions/${a.id}`}/${ok ? "confirm" : "cancel"}`, { method: "POST" }); set({ state: ok ? "done" : "cancelled", href: r.href }); if (ok) { announce(); if (!quiet) toast("C'est fait"); } return null; }
    catch (e) { set({ state: "failed", error: errorMessage(e) }); return errorMessage(e); }
  };
  /** « Oui, les deux » : deux cartes à l'écran, deux accords. Rend faux si la phrase dit autre chose. */
  const both = async (q: string): Promise<boolean> => {
    const cards = turns[turns.length - 1]?.actions?.filter((a) => !a.state || a.state === "pending") ?? [];
    if (cards.length !== 2 || !bothOf(q)) return false;
    for (const a of cards) await decide(a, true, true);
    toast("C'est fait"); return true;
  };
  const reopen = (p: Past) => setTurns((t) => [...t, { role: "user", text: p.question }, { role: "assistant", text: p.text, rows: p.rows, actions: p.actions }]);
  return { status, error, turns, busy, load, quick, ask, decide, both, mark, reopen, clear: () => setTurns([]) };
}
export type Talk = ReturnType<typeof useConversation>;

/** Une ligne de réponse : un écran de Veanio, un numéro à composer, ou une simple information. */
export function RowLink({ href, onNavigate, className, hover, children }: { href: string | null; onNavigate?: () => void; className: string; hover: string; children: React.ReactNode }) {
  if (!href) return <div className={className}>{children}</div>;
  if (href.startsWith("http")) return <a href={href} target="_blank" rel="noreferrer" className={cx(className, hover)}>{children}</a>;
  return href.startsWith("tel:") ? <a href={href} className={cx(className, hover)}>{children}</a> : <Link href={href} onClick={onNavigate} className={cx(className, hover)}>{children}</Link>;
}
export const RowIcon = ({ href, className }: { href: string | null; className: string }) => (!href ? null : href.startsWith("tel:") ? <Phone aria-hidden className="h-5 w-5 shrink-0 text-signal" /> : <ChevronRight aria-hidden className={cx("h-4 w-4 shrink-0", className)} />);

export const isOpen = (a: Action) => !a.state || a.state === "pending" || a.state === "busy";
export const STATE = { done: "Fait", cancelled: "Abandonné", failed: "Pas fait", expired: "Expirée, redemandez-la", pending: "À confirmer", busy: "À confirmer" };

/** `from` : ne montrer que la suite, à partir de ce rang. `still` : le parent fait défiler lui-même. `onDecide` et `onAsk` : la voix suit ce qui est touché. */
export function Turns({ talk, from = 0, onNavigate, className, still, onDecide, onAsk }: { talk: Talk; from?: number; onNavigate?: () => void; className?: string; still?: boolean; onDecide?: (a: Action, ok: boolean) => void; onAsk?: (q: string) => void }) {
  const { turns, busy } = talk, decide = onDecide ?? talk.decide, ask = onAsk ?? talk.ask, end = useRef<HTMLDivElement>(null);
  useEffect(() => { if (turns.length && !still) end.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [turns.length, busy, still]);
  return (
    <div className={className}>
      <ol aria-live="polite" className="space-y-4">{turns.map((t, i) => i < from ? null : (
        <li key={i} className={cx("flex", t.role === "user" ? "justify-end" : "justify-start")}>
          {t.role === "user" ? <p className="max-w-[85%] break-words rounded-card bg-ink px-4 py-2.5 text-white">{t.text}</p> : (
            <div className="fade-in w-full max-w-[95%] space-y-3">
              <p className={cx("whitespace-pre-line", t.error && "text-danger")}>{t.text}</p>
              {!!t.rows?.length && <ul className="divide-y divide-line overflow-hidden rounded-card bg-surface shadow-card">{t.rows.map((r, k) => { const inner = <><span className="min-w-0 flex-1"><span className="block font-medium">{r.title}</span>{r.sub && <span className="line-clamp-3 text-sm text-ink-muted">{r.sub}</span>}</span><RowIcon href={r.href} className="text-ink-subtle" /></>;
                return <li key={k}><RowLink href={r.href} onNavigate={onNavigate} className="flex items-center gap-3 px-4 py-3" hover="hover:bg-sunken/70">{inner}</RowLink></li>; })}</ul>}
              {t.model && <p className="text-xs text-ink-muted">{t.model.name ? `${t.model.name}, ${t.model.place}. ${t.model.why[0].toUpperCase()}${t.model.why.slice(1)}.` : t.model.why}</p>}
              {t.error && i === turns.length - 1 && turns[i - 1]?.role === "user" && <Button variant="secondary" loading={busy} onClick={() => ask(turns[i - 1].text)}>Réessayer</Button>}
              {t.actions?.map((a) => { const open = isOpen(a); return (
                <Card key={a.id} className={cx("border", open ? "border-signal/40" : "border-line")}>
                  <p className="text-sm font-semibold">{STATE[a.state ?? "pending"]}</p>
                  <p className="mt-1 whitespace-pre-line text-sm">{a.summary}</p>
                  {a.error && <Alert className="mt-3">{a.error}</Alert>}
                  {open && <div className="mt-3 flex gap-2"><Button loading={a.state === "busy"} icon={<Check className="h-4 w-4" />} onClick={() => decide(a, true)}>Confirmer</Button><Button variant="secondary" disabled={a.state === "busy"} icon={<X className="h-4 w-4" />} onClick={() => decide(a, false)}>Non merci</Button></div>}
                  {a.state === "done" && a.href && <Link href={a.href} onClick={onNavigate} className="mt-1 inline-flex min-h-11 items-center pr-4 text-sm font-medium underline underline-offset-2">Voir</Link>}
                </Card>); })}
              {!!t.suggestions?.length && i === turns.length - 1 && <div className="flex flex-wrap gap-2">{t.suggestions.map((x) => <button key={x} type="button" disabled={busy} onClick={() => ask(x)} className="press min-h-11 rounded-full border border-line-strong bg-surface px-4 text-left text-sm font-medium">{x}</button>)}</div>}
            </div>)}
        </li>))}
        {busy && <li className="flex items-center gap-2 text-sm text-ink-muted"><Sparkles aria-hidden className="h-4 w-4 animate-pulse text-signal-strong" />Je regarde…</li>}
      </ol>
      <div ref={end} className="scroll-mb-44 lg:scroll-mb-32" />{/* la zone d'écriture et les onglets restent devant : le bouton « Confirmer » doit se voir au-dessus */}
    </div>
  );
}

export function QuickList({ list, onPick }: { list: Quick[]; onPick: (key: string, label: string) => void }) {
  return (
    <ul className="stagger grid gap-2.5 sm:grid-cols-[repeat(auto-fit,minmax(15rem,1fr))]">{list.map(([k, l, Icon]) => (
      <li key={k}><button type="button" onClick={() => onPick(k, l)} className="press-soft flex min-h-16 w-full items-center gap-3 rounded-card bg-surface px-4 py-3 text-left font-medium shadow-card"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-signal-soft text-signal-strong"><Icon aria-hidden className="h-[18px] w-[18px]" strokeWidth={1.9} /></span>{l}</button></li>))}</ul>
  );
}
export function QuickChips({ list, busy, onPick }: { list: Quick[]; busy: boolean; onPick: (key: string, label: string) => void }) {
  return <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">{list.map(([k, l]) => <button key={k} type="button" disabled={busy} onClick={() => onPick(k, l)} className="press min-h-11 shrink-0 whitespace-nowrap rounded-full border border-line-strong bg-surface px-3.5 text-sm font-medium disabled:opacity-50">{l}</button>)}</div>;
}

export function Composer({ talk, client, className, onVoice }: { talk: Talk; client?: AssistantClient | null; className?: string; onVoice?: () => void }) {
  const [text, setText] = useState("");
  const send = async (e?: React.FormEvent) => { e?.preventDefault(); const q = text.trim(); if (!q || talk.busy) return; setText("");
    if (await talk.both(q)) return;
    // Une carte attend : « oui » la confirme et « non » l'abandonne, comme à voix haute.
    const card = talk.turns[talk.turns.length - 1]?.actions?.find((a) => !a.state || a.state === "pending"), word = card ? yesNo(q) : null;
    if (card && word !== null) talk.decide(card, word); else talk.ask(q); };
  return (
    <form onSubmit={send} className={cx("flex items-end gap-2 rounded-frame border border-line bg-surface p-2", className)}>
      <textarea rows={1} value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} aria-label="Votre demande"
        placeholder={client ? "Mets-le jeudi à 14h" : "Mets Nora jeudi à 14h"} className="max-h-32 min-h-11 flex-1 resize-none bg-transparent px-3 py-2.5 !outline-none placeholder:whitespace-nowrap placeholder:text-ink-subtle" />
      {onVoice && !text.trim() && <button type="button" onClick={onVoice} aria-label="Parler à Veanio" title="Parler à Veanio" className="press grid h-11 w-11 place-items-center rounded-full bg-signal text-ink"><Mic aria-hidden className="h-5 w-5" /></button>}
      <button type="submit" disabled={!text.trim() || talk.busy} aria-label="Envoyer" className="press grid h-11 w-11 place-items-center rounded-full bg-ink text-white disabled:opacity-40"><ArrowUp aria-hidden className="h-5 w-5" /></button>
    </form>
  );
}
