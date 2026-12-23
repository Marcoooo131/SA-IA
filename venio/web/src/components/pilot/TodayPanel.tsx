"use client";
// Haut du tableau de bord : bouton de synthèse, ce qui attend l'équipe, objectifs du mois.
import { Presentation } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useStaff } from "@/components/crm/CrmShell";
import { Button, Card, CardHeader, buttonClass, useToast } from "@/components/ui";
import type { Today } from "@/lib/pilot";
import { GoalsSheet } from "./GoalsSheet";
import { GoalBars, NotReady, useLoad } from "./common";

export const WeekButton = () => <Link href="/crm/reunion" className={buttonClass("primary", "lg", "w-full sm:w-auto")}><Presentation aria-hidden className="h-5 w-5" />Synthèse de la semaine</Link>;

export function TodayPanel() {
  const staff = useStaff(), toast = useToast();
  const { data: d, load } = useLoad<Today>("/crm/pilotage/aujourdhui");
  const [edit, setEdit] = useState(false);
  if (!d) return null;
  if (!d.ready) return <NotReady />;
  const todo = ([[d.tickets, "demande client sans réponse", "demandes client sans réponse", "/crm/demandes"], [d.contents, "publication à sortir", "publications à sortir", "/crm/marketing"],
    [d.actions, "action décidée en réunion", "actions décidées en réunion", "/crm/reunion"], [d.bugs, "bug à corriger", "bugs à corriger", "/crm/developpement"]] as const).filter(([n]) => n > 0);
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card><CardHeader title="À faire maintenant" />
        {todo.length === 0 ? <p className="text-sm text-ink-muted">Rien en attente. Bon moment pour préparer la prochaine publication.</p>
          : <ul className="-my-1 divide-y divide-line">{todo.map(([n, one, many, href]) => <li key={href}><Link href={href} className="flex min-h-11 items-center gap-3 py-1.5 hover:underline"><span className="tabular grid h-8 min-w-8 place-items-center rounded-full bg-signal-soft px-2 text-sm font-semibold text-signal-strong">{n}</span>{n > 1 ? many : one}</Link></li>)}</ul>}
      </Card>
      <Card><CardHeader title="Objectifs du mois" action={staff.can.manage_access && <Button size="sm" variant="secondary" onClick={() => setEdit(true)}>{d.goals.length ? "Modifier" : "Fixer"}</Button>} />
        {d.goals.length ? <GoalBars goals={d.goals} /> : <p className="text-sm text-ink-muted">Fixez deux ou trois objectifs : ils s&apos;affichent ici et dans la synthèse de la semaine.</p>}
      </Card>
      {edit && <GoalsSheet values={d.goal_values} onClose={() => setEdit(false)} onDone={() => { setEdit(false); toast("Objectifs enregistrés"); load(); }} />}
    </div>
  );
}
