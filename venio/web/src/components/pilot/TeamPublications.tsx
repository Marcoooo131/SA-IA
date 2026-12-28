"use client";
// Publications des comptes Instagram et TikTok de Veanio, dans le back-office.
import { useState } from "react";
import { useStaff } from "@/components/crm/CrmShell";
import { type Helper, Publications, type Start } from "@/components/pilot/Publications";
import { Button, Field, Select } from "@/components/ui";
import type { Network } from "@/lib/pilot";
import { SUBJECTS, TRADES, suggest } from "@/lib/publications";

/** Textes tout prêts pour les comptes de Veanio. */
const TeamHelper: Helper = function TeamHelper({ caption, use }) {
  const [idea, setIdea] = useState({ subject: "appel", trade: "tous", n: 0 }), text = suggest(idea.subject, idea.trade, idea.n);
  return (
    <div className="space-y-3 rounded-card bg-sunken p-3">
      <div className="grid grid-cols-2 gap-3"><Field label="Sujet"><Select value={idea.subject} onChange={(e) => setIdea({ ...idea, subject: e.target.value, n: 0 })}>{Object.entries(SUBJECTS).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}</Select></Field>
        <Field label="Métier"><Select value={idea.trade} onChange={(e) => setIdea({ ...idea, trade: e.target.value })}>{Object.entries(TRADES).map(([k, t]) => <option key={k} value={k}>{t.label}</option>)}</Select></Field></div>
      <p className="whitespace-pre-line text-sm">{text}</p>
      <div className="flex flex-wrap gap-2"><Button size="sm" onClick={() => use(text)}>{caption.trim() ? "Remplacer mon texte" : "Utiliser ce texte"}</Button>
        {SUBJECTS[idea.subject].texts.length > 1 && <Button size="sm" variant="secondary" onClick={() => setIdea({ ...idea, n: idea.n + 1 })}>Une autre</Button>}</div></div>
  );
};

export function TeamPublications({ networks, ...rest }: { networks: Network[]; wish?: Start | null; onWish?: () => void }) {
  const staff = useStaff();
  return <Publications {...rest} desk={{ base: "/crm/publications", nets: ["instagram", "tiktok"], edit: staff.can.edit, approve: staff.can.manage_access, helper: TeamHelper, team: true, best: Object.fromEntries(networks.map((n) => [n.network, n.best])) }} />;
}
