// Démonstration : prospection LinkedIn, personnes fictives. Les étapes avancent en mémoire, rien n'est enregistré.
const ago = (days: number) => new Date(Date.now() - days * 86400000).toISOString();
const BYE = "Si ce n'est pas un sujet pour vous, dites-le-moi et je ne vous écrirai plus.\n\nCamille";
const OFFER = "Avec Veanio, la personne dont vous manquez l'appel reçoit tout de suite un SMS avec un lien, et choisit elle-même un créneau que vous avez laissé libre.";

type Row = { id: string; full_name: string; company: string | null; trade_label: string; city: string; url: string | null; step: string; outcome: string | null; message: string | null; memo: string | null;
  invited_at: string | null; written_at: string | null; followed_up_at: string | null; replied_at: string | null; emailed_at: string | null };
const row = (id: string, full_name: string, company: string | null, trade_label: string, step: string, v: Partial<Row> = {}): Row => ({ id, full_name, company, trade_label, city: "Rennes", url: null, step, outcome: null, message: null, memo: null,
  invited_at: null, written_at: null, followed_up_at: null, replied_at: null, emailed_at: null, ...v });
const ROWS: Row[] = [
  row("l1", "Hélène Exemple", "Agence du Mail", "Agence immobilière", "a_inviter"), row("l2", "Marc Exemple", "Garage du Canal", "Garage automobile", "a_inviter", { emailed_at: ago(5) }), row("l3", "Inès Exemple", null, "Coiffeur", "a_inviter"),
  row("l4", "Yann Exemple", "Clés de l'Ouest", "Agence immobilière", "invite", { invited_at: ago(2) }), row("l5", "Sophie Exemple", "Immobilier des Lices", "Agence immobilière", "a_ecrire", { invited_at: ago(3), url: "https://www.linkedin.com/in/exemple" }),
  row("l6", "Paul Exemple", "Crèche Les Lutins", "Crèche", "ecrit", { invited_at: ago(12), written_at: ago(9), message: "Bonjour Paul," }),
  row("l7", "Nora Exemple", "Studio Nora", "Esthétique, ongles", "repondu", { invited_at: ago(15), written_at: ago(11), replied_at: ago(1), outcome: "interesse", message: "Bonjour Nora,", memo: "Appel prévu mardi à 14 h." })];
const VIEWS: Record<string, string[]> = { a_inviter: ["a_inviter"], invites: ["invite"], a_ecrire: ["a_ecrire"], suivi: ["ecrit", "repondu"] };
const due = (r: Row) => r.step === "ecrit" && !r.followed_up_at && Date.parse(r.written_at!) < Date.now() - 7 * 86400000;
let today = 4;

export function demoLinkedin(method: string, path: string, qs?: string, body?: unknown): unknown {
  const [, id, what] = path.match(/^\/crm\/linkedin\/([^/]+)(?:\/([^/]+))?$/) ?? [];
  if (id === "search") return { added: 0, companies: 0, unnamed: 0, more: false };
  const r = ROWS.find((x) => x.id === id), b = (body ?? {}) as Record<string, string>, now = new Date().toISOString();
  if (method === "POST" && what === "stop") { ROWS.splice(ROWS.indexOf(r!), 1); return { ok: true }; }
  if (method === "POST" && what === "step" && r) {
    if (b.to === "invite") { r.invited_at = now; today++; }
    if (b.to === "ecrit") { r.written_at = now; r.message = b.message; }
    if (b.to === "a_inviter" && r.step === "invite") { r.invited_at = null; today--; }
    if (b.to === "relance") r.followed_up_at = now; else r.step = b.to;
    if (b.to === "repondu") { r.replied_at ??= now; r.outcome = b.outcome; }
    return { ok: true };
  }
  if (method === "PATCH" && r) { Object.assign(r, b); return { url: r.url, memo: r.memo }; }
  if (method === "POST") { ROWS.unshift(row(`n${ROWS.length}`, b.full_name, b.company || null, "Autre métier", b.connected ? "a_ecrire" : "a_inviter", { url: b.url, city: b.city })); return { id: "n" }; }
  const vue = new URLSearchParams(qs).get("vue") ?? "a_inviter", count = (v: string) => ROWS.filter((x) => VIEWS[v].includes(x.step)).length;
  return { counts: { a_inviter: count("a_inviter"), invites: count("invites"), a_ecrire: count("a_ecrire"), suivi: count("suivi"), relances: ROWS.filter(due).length }, today, daily: 15, note_max: 200,
    templates: [{ key: "decouverte", label: "Découverte" }, { key: "avis", label: "Demander un avis" }],
    trades: [{ key: "immobilier", label: "Agence immobilière" }, { key: "garage", label: "Garage automobile" }, { key: "creche", label: "Crèche" }, { key: "coiffure", label: "Coiffeur" }, { key: "autre", label: "Autre métier" }],
    contacts: ROWS.filter((x) => VIEWS[vue].includes(x.step)).sort((x, y) => Number(due(y)) - Number(due(x))).map((x) => {
      const first = x.full_name.split(" ")[0], hello = `Bonjour ${first},${x.invited_at ? " merci d'avoir accepté mon invitation." : ""}`;
      return { ...x, mine: true, owner_name: x.invited_at ? "Camille Dupont" : null, due: due(x), search_url: `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(x.full_name)}`,
        note: `Bonjour ${first}, je m'occupe de Veanio, un outil pour les indépendants qui ne peuvent pas toujours décrocher. J'aimerais avoir votre avis.`,
        texts: { decouverte: `${hello}\n\nJe m'occupe de Veanio. ${OFFER}\n\nEst-ce que les appels manqués sont un vrai sujet pour vous ? Pour voir ce que ça donne, la démo prend 2 minutes : https://veanio.fr/demo\n\n${BYE}`,
          avis: `${hello}\n\nJe m'occupe de Veanio, un outil récent qui répond par SMS aux appels manqués et laisse les clients réserver seuls. Je cherche quelques professionnels pour l'essayer et me dire franchement ce qui manque.\n\nL'essai dure 14 jours, sans carte bancaire. Est-ce que vous auriez envie d'y jeter un œil ? https://veanio.fr\n\n${BYE}`,
          relance: `Bonjour ${first},\n\nJe reviens une seule fois vers vous, au sujet des appels que vous ne pouvez pas prendre. La démo est ici si vous voulez y jeter un œil : https://veanio.fr/demo\n\nSi ce n'est pas le moment, pas besoin de répondre : je ne vous écrirai plus.\n\nCamille` } };
    }) };
}
