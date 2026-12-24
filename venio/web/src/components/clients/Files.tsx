"use client";
// Photos et documents d'un client : ceux qu'il a envoyés avec ses demandes, et ceux que l'équipe ajoute.
import { FileText, Paperclip, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { Sheet } from "@/components/agenda/Sheet";
import { Alert, Button, ConfirmDialog, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { type ClientFile, showDay } from "@/lib/clients";
import { fileUrl } from "@/lib/routes";

export function ClientFiles({ id, files, onChanged }: { id: string; files: ClientFile[]; onChanged: () => void }) {
  const toast = useToast(), input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<ClientFile | null>(null);
  const [erasing, setErasing] = useState(false);
  const [all, setAll] = useState(false);
  const add = async (list: FileList | null) => {
    if (!list?.length) return;
    setBusy(true); setError("");
    let done = 0;
    try { for (const f of [...list].slice(0, 10)) { const form = new FormData(); form.append("file", f); await api(`/clients/${id}/files`, { method: "POST", form }); done++; } } catch (e) { setError(errorMessage(e)); }
    if (done) { toast(done > 1 ? `${done} fichiers ajoutés` : "Fichier ajouté"); onChanged(); }
    setBusy(false);
    if (input.current) input.current.value = "";
  };
  const remove = async () => { try { await api(`/clients/${id}/files/${view!.id}`, { method: "DELETE" }); toast("Fichier supprimé"); setView(null); onChanged(); } catch (e) { setError(errorMessage(e)); } setErasing(false); };
  const shown = all ? files : files.slice(0, 6);
  return (
    <section aria-label="Photos et documents" className="space-y-3">
      <div className="flex items-center justify-between gap-3"><h3 className="text-sm font-semibold">Photos et documents</h3>
        <Button size="sm" variant="secondary" loading={busy} icon={<Paperclip className="h-4 w-4" />} onClick={() => input.current?.click()}>Ajouter</Button>
        <input ref={input} type="file" multiple hidden aria-label="Ajouter des photos ou des PDF" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => add(e.target.files)} /></div>
      {error && <Alert>{error}</Alert>}
      {files.length === 0 ? <p className="text-sm text-ink-muted">Avant, après, devis signé… Visible par votre équipe seulement.</p> : (
        <ul className="grid grid-cols-3 gap-2">{shown.map((f) => (
          <li key={f.id}><button type="button" onClick={() => setView(f)} aria-label={`Ouvrir ${f.name}`} className="press block w-full overflow-hidden rounded-control bg-sunken">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {f.mime.startsWith("image/") ? <img src={fileUrl(f.id)} alt="" loading="lazy" className="aspect-square w-full object-cover" /> : <span className="grid aspect-square place-content-center justify-items-center gap-1.5 p-2 text-xs text-ink-muted"><FileText aria-hidden className="h-6 w-6" /><span className="line-clamp-2 break-all">{f.name}</span></span>}
          </button></li>))}</ul>)}
      {files.length > 6 && !all && <Button size="sm" variant="ghost" onClick={() => setAll(true)}>Voir les {files.length} fichiers</Button>}
      {view && <Sheet title={view.name} subtitle={`${view.added ? "Ajouté" : "Envoyé par le client"} le ${showDay(view.created_at)}`} onClose={() => setView(null)}
        footer={<div className="flex gap-2"><a href={fileUrl(view.id)} target="_blank" rel="noreferrer" className="press inline-flex h-11 items-center rounded-control border border-line-strong px-4 text-sm font-medium">Ouvrir en grand</a>{view.added && <Button variant="ghost" icon={<Trash2 className="h-4 w-4" />} onClick={() => setErasing(true)}>Supprimer</Button>}</div>}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {view.mime.startsWith("image/") ? <img src={fileUrl(view.id)} alt={view.name} className="w-full rounded-card" /> : <p className="text-ink-muted">Document PDF. Touchez « Ouvrir en grand » pour le lire.</p>}
      </Sheet>}
      <ConfirmDialog open={erasing} title="Supprimer ce fichier ?" confirmLabel="Supprimer" onCancel={() => setErasing(false)} onConfirm={remove}>Il sera effacé pour toute l&apos;équipe, sans retour possible.</ConfirmDialog>
    </section>
  );
}
