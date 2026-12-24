"use client";
import { useState } from "react";
import { useMe } from "@/components/AppShell";
import { Sheet } from "@/components/agenda/Sheet";
import { DEEP, navFor } from "@/components/shell/nav";
import { Alert, Button, Checkbox, cx, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { DEFAULT_STATS, SECTIONS, STATS, type Home, type StatKey } from "./home";

export function Customize({ home, planity, onClose, onSaved }: { home: Home; planity: boolean; onClose: () => void; onSaved: (h: Home) => void }) {
  const me = useMe(), toast = useToast();
  const [h, setH] = useState(home);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const links = [...navFor(me).flatMap((g) => g.items).filter((n) => n.href !== "/app"), ...DEEP.filter((n) => /^\/app(\/[a-z-]+)*(\?[a-z]+=[a-z0-9]+)?$/.test(n.href) && (me.role !== "member" || !n.href.startsWith("/app/employes")))];
  const flip = (k: "stats" | "shortcuts", v: string, max: number) => setH((x) => ({ ...x, [k]: x[k].includes(v) ? x[k].filter((y) => y !== v) : x[k].length < max ? [...x[k], v] : x[k] }));
  const save = async (next: Home) => { setBusy(true); setError(""); try { await api("/dashboard/home", { method: "PUT", body: next }); toast("Accueil enregistré"); onSaved(next); } catch (e) { setError(errorMessage(e)); setBusy(false); } };
  const pick = (on: boolean, full: boolean) => cx("press min-h-11 rounded-full border px-4 text-sm font-medium transition-colors", on ? "border-ink bg-ink text-white" : "border-line-strong bg-surface", !on && full && "opacity-45");
  return (
    <Sheet title="Mon accueil" subtitle="Pour vous seul, sur tous vos appareils" onClose={onClose}
      footer={<div className="flex flex-wrap gap-2"><Button loading={busy} onClick={() => save(h)}>Enregistrer</Button><Button variant="ghost" onClick={() => save({ stats: [], hidden: [], shortcuts: [] })}>Revenir au départ</Button></div>}>
      <div className="space-y-7">
        {error && <Alert>{error}</Alert>}
        <section aria-labelledby="c-raccourcis"><h3 id="c-raccourcis" className="font-semibold">Raccourcis</h3><p className="mb-3 text-sm text-ink-muted">{h.shortcuts.length} sur 6, dans l&apos;ordre où vous les touchez.</p>
          <div className="flex flex-wrap gap-2">{links.map((n) => { const i = h.shortcuts.indexOf(n.href); return <button key={n.href} type="button" aria-pressed={i >= 0} onClick={() => flip("shortcuts", n.href, 6)} className={pick(i >= 0, h.shortcuts.length >= 6)}>{i >= 0 && <span className="tabular mr-1.5 text-signal">{i + 1}</span>}{n.label}</button>; })}</div></section>
        <section aria-labelledby="c-chiffres"><h3 id="c-chiffres" className="font-semibold">Chiffres</h3><p className="mb-3 text-sm text-ink-muted">{h.stats.length || DEFAULT_STATS.length} sur 4{!h.stats.length && ", choix de départ"}</p>
          <div className="flex flex-wrap gap-2">{(Object.keys(STATS) as StatKey[]).filter((k) => !planity || !STATS[k].form).map((k) => { const on = h.stats.includes(k); return <button key={k} type="button" aria-pressed={on} onClick={() => flip("stats", k, 4)} className={pick(on, h.stats.length >= 4)}>{STATS[k].label}</button>; })}</div></section>
        <section aria-labelledby="c-blocs"><h3 id="c-blocs" className="mb-3 font-semibold">Blocs affichés</h3><div className="space-y-3">{SECTIONS.map(([k, l]) => <Checkbox key={k} checked={!h.hidden.includes(k)} onChange={() => setH((x) => ({ ...x, hidden: x.hidden.includes(k) ? x.hidden.filter((y) => y !== k) : [...x.hidden, k] }))} label={l} />)}</div></section>
      </div>
    </Sheet>
  );
}
