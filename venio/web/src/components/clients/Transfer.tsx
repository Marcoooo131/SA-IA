"use client";
// Arriver avec sa liste de clients, et repartir avec : l'import montre le résultat exact avant tout accord, le classeur s'ouvre dans Excel.
import { CheckCircle2, Download, FileSpreadsheet, FolderDown } from "lucide-react";
import { useRef, useState } from "react";
import { Sheet } from "@/components/agenda/Sheet";
import { Alert, Button, Spinner, buttonClass } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { fullName, showPhone } from "@/lib/clients";

type Result = { added: number; known: number; problem_count: number; problems: { line: number; name?: string; why: string; kept?: boolean }[]; sample: { first_name: string; last_name: string | null; phone: string | null; email: string | null; address?: string | null }[]; done: boolean };
const n = (v: number, one: string, many: string) => `${v} ${v > 1 ? many : one}`;

export function ImportSheet({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [file, setFile] = useState<File | null>(null), [r, setR] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), input = useRef<HTMLInputElement>(null);
  const send = async (f: File, confirm: boolean) => {
    setBusy(true); setError("");
    const form = new FormData(); form.set("file", f); form.set("confirm", confirm ? "1" : "0");
    try { setR(await api<Result>("/clients/import", { method: "POST", form })); if (confirm) onDone(); } catch (e) { setError(errorMessage(e)); setR(null); }
    setBusy(false);
  };
  const pick = (f?: File) => { if (f) { setFile(f); setR(null); void send(f, false); } };
  return (
    <Sheet title="Importer mes clients" subtitle="Depuis Excel, votre téléphone ou un autre logiciel" onClose={onClose}
      footer={r?.done ? <Button size="lg" className="w-full" onClick={onClose}>Voir mes clients</Button> : r && r.added > 0 ? <Button size="lg" className="w-full" loading={busy} onClick={() => send(file!, true)}>Ajouter {n(r.added, "client", "clients")}</Button> : undefined}>
      <div className="space-y-5">
        <input ref={input} type="file" accept=".xlsx,.csv,.txt" className="sr-only" aria-label="Choisir un fichier" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
        {!r?.done && <>
          <p className="text-sm text-ink-muted">Un tableau <strong className="font-semibold text-ink">.xlsx</strong> ou <strong className="font-semibold text-ink">.csv</strong>. La première ligne donne le nom des colonnes : Prénom, Nom, Téléphone, E-mail, Adresse, Note. L&apos;ordre ne compte pas.</p>
          <Button variant={r ? "secondary" : "primary"} size="lg" className="w-full" icon={<FileSpreadsheet className="h-5 w-5" />} onClick={() => input.current?.click()}>{r ? "Choisir un autre fichier" : "Choisir mon fichier"}</Button></>}
        {error && <Alert>{error}</Alert>}
        {busy && !r && <Spinner label="Lecture de votre fichier…" />}
        {r && <section aria-live="polite" className="space-y-4">
          <div className="flex items-start gap-3">{r.done && <CheckCircle2 aria-hidden className="mt-0.5 h-6 w-6 shrink-0 text-success" />}
            <div><h3 className="text-lg font-semibold">{r.done ? `${n(r.added, "client ajouté", "clients ajoutés")}` : r.added ? `${n(r.added, "nouveau client", "nouveaux clients")} à ajouter` : "Aucun nouveau client dans ce fichier"}</h3>
              {r.known > 0 && <p className="text-sm text-ink-muted">{n(r.known, "client déjà connu, laissé tel quel", "clients déjà connus, laissés tels quels")}.</p>}
              <p className="text-sm text-ink-muted">{r.done ? "Personne n'a reçu de message." : "Rien n'est encore enregistré, et personne ne recevra de message."}</p></div></div>
          {!r.done && r.sample.length > 0 && <div><p className="mb-1 text-sm font-medium">Voici comment les premiers sont lus :</p>
            <ul className="divide-y divide-line rounded-card bg-paper px-4 text-sm">{r.sample.map((c, i) => <li key={i} className="py-2.5"><span className="block font-medium">{fullName(c)}</span><span className="block break-all text-ink-muted">{[showPhone(c.phone), c.email, c.address].filter(Boolean).join(", ") || "Sans coordonnées"}</span></li>)}</ul></div>}
          {r.problem_count > 0 && <Alert kind="warning" title={n(r.problem_count, "ligne à vérifier", "lignes à vérifier")}><ul className="space-y-1">{r.problems.slice(0, 10).map((p, i) => <li key={i}>Ligne {p.line}{p.name && `, ${p.name}`} : {p.why}{p.kept ? ". Le client est gardé, sans cette coordonnée." : ". Ligne ignorée."}</li>)}</ul>{r.problem_count > 10 && <p className="mt-1">Et {r.problem_count - 10} de plus.</p>}</Alert>}
        </section>}
      </div>
    </Sheet>
  );
}

/** « Mon classeur » : tout ce qu'il faut pour s'en aller, dans un fichier que tout le monde sait ouvrir. */
export function Workbook() {
  const link = buttonClass("secondary", "md", "gap-2 max-sm:w-full");
  return (
    <div className="flex flex-wrap gap-2">
      <a href="/api/export/classeur" className={link}><Download aria-hidden className="h-4 w-4" />Mon classeur Excel</a>
      <a href="/api/export/classeur?photos=1" className={link}><FolderDown aria-hidden className="h-4 w-4" />Classeur, photos et documents</a>
    </div>
  );
}
