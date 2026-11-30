import { useState } from 'react';
import { Download, Trash2 } from 'lucide-react';
import { useStore } from '../../state/store';
import type { Project } from '../../domain/types';
import { go } from '../../router';
import { Button, Card, Field, Input, Tag } from '../../ui/kit';
import { downloadBackup } from '../Projects';

function toCm(v: string): number | null {
  const n = Number(v.replace(',', '.'));
  return v.trim() !== '' && Number.isFinite(n) && n > 0 ? Math.round(n * 10) / 10 : null;
}

export function SettingsTab({ project }: { project: Project }) {
  const patch = useStore((s) => s.patch);
  const setRoom = useStore((s) => s.setRoom);
  const remove = useStore((s) => s.remove);
  const [name, setName] = useState(project.name);
  const [notes, setNotes] = useState(project.notes);
  const [room, setRoomDraft] = useState({
    lengthCm: project.room.lengthCm?.toString() ?? '',
    widthCm: project.room.widthCm?.toString() ?? '',
    heightCm: project.room.heightCm?.toString() ?? '',
  });
  const [saved, setSaved] = useState<string | null>(null);

  const flash = (what: string) => {
    setSaved(what);
    setTimeout(() => setSaved(null), 2000);
  };

  return (
    <div className="space-y-4">
      <Card className="space-y-3">
        <div className="flex items-end gap-2">
          <div className="flex-1">
            <Field label="Nom du projet">
              <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
            </Field>
          </div>
          <Button
              disabled={!name.trim() || name.trim() === project.name}
              onClick={() => {
                patch(project.id, { name: name.trim() });
                flash('nom');
              }}
            >
              Enregistrer
            </Button>
        </div>
        {saved === 'nom' && <p role="status" className="text-sm text-ok">Nom enregistré.</p>}
      </Card>

      <Card className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-bold">Dimensions de la pièce</h2>
          <Tag tone="ocre">À vérifier sur place</Tag>
        </div>
        <p className="text-sm text-pierre">
          En centimètres. Ce sont vos mesures : reprenez-les avant toute commande, de préférence à plusieurs hauteurs.
        </p>
        <div className="grid grid-cols-3 gap-2">
          {(['lengthCm', 'widthCm', 'heightCm'] as const).map((k) => (
            <Field key={k} label={{ lengthCm: 'Longueur', widthCm: 'Largeur', heightCm: 'Hauteur' }[k]}>
              <Input inputMode="decimal" value={room[k]} onChange={(e) => setRoomDraft({ ...room, [k]: e.target.value })} placeholder="cm" />
            </Field>
          ))}
        </div>
        <Button
          variant="secondary"
          onClick={() => {
            setRoom(project.id, { lengthCm: toCm(room.lengthCm), widthCm: toCm(room.widthCm), heightCm: toCm(room.heightCm) });
            flash('dim');
          }}
        >
          Enregistrer les dimensions
        </Button>
        {saved === 'dim' && <p role="status" className="text-sm text-ok">Dimensions enregistrées.</p>}
      </Card>

      <Card className="space-y-3">
        <Field label="Notes">
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={20000}
            rows={6}
            className="w-full rounded-xl border border-sable-dark p-3 focus:border-canard focus:outline-none"
            placeholder="Idées, contacts, questions à poser…"
          />
        </Field>
        <Button
          variant="secondary"
          disabled={notes === project.notes}
          onClick={() => {
            patch(project.id, { notes });
            flash('notes');
          }}
        >
          Enregistrer les notes
        </Button>
        {saved === 'notes' && <p role="status" className="text-sm text-ok">Notes enregistrées.</p>}
      </Card>

      <Card className="space-y-3">
        <h2 className="text-lg font-bold">Données</h2>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => downloadBackup([project])}>
            <Download aria-hidden className="size-5" /> Sauvegarder ce projet
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              if (window.confirm(`Supprimer définitivement « ${project.name} » de cet appareil ?`)) {
                remove(project.id);
                go({ name: 'projects' });
              }
            }}
          >
            <Trash2 aria-hidden className="size-5" /> Supprimer le projet
          </Button>
        </div>
      </Card>
    </div>
  );
}
