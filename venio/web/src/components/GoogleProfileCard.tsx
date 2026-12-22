"use client";
// Fiche Google de l'établissement : ajouter le bouton « Prendre rendez-vous ».
// - Pas à pas guidé : toujours disponible (le lien est copié, le pro le colle sur sa fiche).
// - Publication directe : seulement quand Google a ouvert l'accès à Veanio (« available » renvoyé par l'API).
import { Check, Copy, ExternalLink, MapPin } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Alert, Badge, Button, Card, Spinner, buttonClass, useToast } from "@/components/ui";
import { ApiError, api, errorMessage } from "@/lib/api";

type Status = { link: string; available: boolean; connected: boolean; location_title: string | null; published_at: string | null; bookings: number };
type Location = { name: string; title: string; address: string | null };

const RETURN: Record<string, { kind: "info" | "error"; text: string }> = {
  refuse: { kind: "info", text: "Connexion Google annulée. Vous pouvez réessayer quand vous voulez." },
  expire: { kind: "error", text: "La demande a expiré. Relancez la connexion à Google." },
  droits: { kind: "error", text: "Il manque l'autorisation de gérer votre fiche : recommencez en cochant la case sur l'écran de Google." },
  erreur: { kind: "error", text: "Google n'a pas terminé la connexion. Réessayez dans quelques minutes." },
};

const STEPS = [
  <>Connectez-vous avec le compte Google qui gère votre établissement.</>,
  <>Ouvrez votre fiche, puis <strong>Réservations</strong> (dans Google Maps : <strong>Modifier le profil</strong> puis <strong>Réservations</strong>).</>,
  <>Touchez <strong>Ajouter un lien</strong>, collez votre lien, puis <strong>Enregistrer</strong>.</>,
];

export function GoogleProfileCard() {
  const toast = useToast();
  const [s, setS] = useState<Status | null>(null);
  const [error, setError] = useState("");
  const [guide, setGuide] = useState(false);
  const [locations, setLocations] = useState<Location[] | null>(null);
  const [chosen, setChosen] = useState("");
  const [busy, setBusy] = useState("");
  const [inApp, setInApp] = useState(false);
  const [back, setBack] = useState<string | null>(null);

  const loadLocations = useCallback(async () => {
    const d = await api<{ locations: Location[]; selected: string | null }>("/google-business/locations");
    setLocations(d.locations);
    setChosen(d.selected ?? (d.locations.length === 1 ? d.locations[0].name : ""));
  }, []);
  const reload = useCallback(async () => {
    const d = await api<Status>("/google-business");
    setS(d);
    if (!d.connected) setLocations(null);
    return d;
  }, []);

  useEffect(() => {
    // L'application Veanio affiche cette page dans une vue intégrée, où Google interdit de se connecter.
    setInApp(/; wv\)/.test(navigator.userAgent));
    const result = new URLSearchParams(window.location.search).get("google");
    setBack(result);
    reload().then((d) => (d.available && d.connected && !d.published_at ? loadLocations() : undefined)).catch((e) => setError(errorMessage(e)));
  }, [reload, loadLocations]);

  const run = async (key: string, action: () => Promise<unknown>) => {
    setBusy(key); setError("");
    try { await action(); } catch (e) {
      setError(errorMessage(e));
      if (e instanceof ApiError && e.code === "google_reconnect") await reload().catch(() => {});
    }
    setBusy("");
  };
  const copyLink = async () => {
    try { await navigator.clipboard.writeText(s!.link); toast("Lien copié."); } catch { toast("Copie impossible : sélectionnez le lien.", "error"); }
  };

  if (!s) return error ? <Alert>{error}</Alert> : <Card><Spinner /></Card>;
  const direct = s.available && !inApp;

  return (
    <Card className="space-y-4" id="fiche-google">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-control bg-signal-soft text-signal-strong"><MapPin aria-hidden className="h-5 w-5" /></span>
        <div>
          <h2 className="flex flex-wrap items-center gap-2 font-semibold">Votre fiche Google {s.published_at && <Badge tone="good">Publié</Badge>}</h2>
          <p className="mt-0.5 text-sm text-ink-muted">Ajoutez le bouton de rendez-vous sur Google et Google Maps : vos clients arrivent directement sur votre page de réservation.</p>
        </div>
      </div>

      {back && RETURN[back] && !s.connected && <Alert kind={RETURN[back].kind}>{RETURN[back].text}</Alert>}
      {error && <Alert>{error}</Alert>}

      {s.published_at && (
        <div className="space-y-2 text-sm">
          <p>Lien publié sur <strong>{s.location_title}</strong> le {new Date(s.published_at).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}. Google peut mettre un peu de temps à l&apos;afficher.</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" loading={busy === "list"} onClick={() => run("list", loadLocations)}>Changer de fiche</Button>
            <Button size="sm" variant="ghost" loading={busy === "del"} onClick={() => run("del", async () => { setS(await api<Status>("/google-business/publish", { method: "DELETE" })); toast("Lien retiré de votre fiche."); await loadLocations(); })}>Retirer le lien</Button>
          </div>
        </div>
      )}

      {direct && !s.connected && (
        <Button loading={busy === "connect"} onClick={() => run("connect", async () => { window.location.assign((await api<{ url: string }>("/google-business/connect", { method: "POST" })).url); })}>
          Publier sur ma fiche Google
        </Button>
      )}

      {s.connected && !s.published_at && !locations && !error && <Spinner label="Recherche de vos fiches…" />}
      {locations && locations.length === 0 && <Alert kind="warning">Ce compte Google ne gère aucune fiche d&apos;établissement. Déconnectez-le et recommencez avec le bon compte.</Alert>}
      {locations && locations.length > 0 && (
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-medium">Sur quelle fiche publier le bouton ?</legend>
          {locations.map((l) => (
            <label key={l.name} className="flex cursor-pointer items-start gap-3 rounded-control border border-line p-3 text-sm has-[:checked]:border-ink">
              <input type="radio" name="fiche" className="mt-0.5 h-4 w-4 accent-[var(--color-ink)]" checked={chosen === l.name} onChange={() => setChosen(l.name)} />
              <span><span className="block font-medium">{l.title}</span>{l.address && <span className="block text-ink-muted">{l.address}</span>}</span>
            </label>
          ))}
          <Button disabled={!chosen} loading={busy === "publish"} onClick={() => run("publish", async () => {
            setS(await api<Status>("/google-business/publish", { method: "POST", body: { location: chosen } })); setLocations(null); toast("Publié sur votre fiche Google.");
          })}>Publier</Button>
        </fieldset>
      )}

      {!s.published_at && !direct && !guide && <Button onClick={() => setGuide(true)}>Ajouter à ma fiche Google</Button>}
      {!s.published_at && direct && !guide && <button type="button" className="block text-sm underline" onClick={() => setGuide(true)}>Le faire moi-même, étape par étape</button>}

      {guide && !s.published_at && (
        <div className="space-y-4 rounded-control bg-paper p-4">
          <ol className="space-y-3 text-sm">
            {STEPS.map((t, i) => (
              <li key={i} className="flex gap-3"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-ink text-xs font-semibold text-white">{i + 1}</span><span className="pt-0.5">{t}</span></li>
            ))}
          </ol>
          <p className="break-all rounded-control border border-line bg-surface px-3 py-2 text-sm">{s.link}</p>
          <div className="flex flex-wrap gap-2">
            {!inApp && (
              <a href="https://business.google.com/" target="_blank" rel="noreferrer" onClick={copyLink} className={buttonClass("primary")}>
                Copier le lien et ouvrir Google<ExternalLink aria-hidden className="h-4 w-4" />
              </a>
            )}
            <Button variant={inApp ? "primary" : "secondary"} icon={<Copy className="h-4 w-4" />} onClick={copyLink}>Copier le lien</Button>
          </div>
          {inApp && <p className="text-sm text-ink-muted">Ouvrez ensuite l&apos;application Google Maps, puis votre fiche.</p>}
          <p className="text-sm text-ink-muted">Pas de rubrique « Réservations » ? Google ne la propose pas à tous les métiers. Collez alors le lien dans <strong>Site web</strong>.</p>
        </div>
      )}

      {s.bookings > 0 && <p className="flex items-center gap-1.5 text-sm font-medium"><Check aria-hidden className="h-4 w-4 text-success" />{s.bookings} rendez-vous pris depuis votre fiche Google</p>}
      {s.connected && (
        <button type="button" className="text-left text-sm text-ink-muted underline" disabled={busy === "off"}
          onClick={() => run("off", async () => { setS(await api<Status>("/google-business", { method: "DELETE" })); setLocations(null); toast("Compte Google déconnecté."); })}>
          Déconnecter mon compte Google{s.published_at ? " (le lien reste sur la fiche)" : ""}
        </button>
      )}
    </Card>
  );
}
