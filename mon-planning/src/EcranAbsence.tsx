import { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { ajouter, chiffres, date, iso, jourLong, majuscule, MOIS, weekend } from './dates';
import { auPlanning, journee, joursOuvres, MOTIFS, type Demande, type Planning } from './planning';
import { ecrire, lire } from './stockage';
import { C, commun, F } from './theme';

type Props = { planning: Planning; agent: string; aujourdhui: string; demandes: Demande[]; ajouterDemande: (d: Demande) => void; retirer: (id: string) => void };

const periode = (a: string, b: string) => (a === b ? `le ${jourLong(a)}` : `du ${jourLong(a)} au ${jourLong(b)}`);

export function EcranAbsence({ planning, agent, aujourdhui, demandes, ajouterDemande, retirer }: Props) {
  const [motif, setMotif] = useState(MOTIFS[0]);
  const [debut, setDebut] = useState<string | null>(null);
  const [fin, setFin] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [mail, setMail] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  // La dernière adresse utilisée est retenue sur le téléphone, et reste modifiable.
  useEffect(() => { lire<string>('mail').then((m) => m && setMail((actuel) => actuel || m)); }, []);
  const adresse = mail.trim();
  const mailValide = /^[^\s@,;?&]+@[^\s@,;?&]+\.[^\s@,;?&]+$/.test(adresse);
  const nom = planning.agents[agent].nom;
  const dernier = fin ?? debut;
  const ouvres = debut && dernier ? joursOuvres(planning, agent, debut, dernier) : [];
  const pret = ouvres.length > 0;

  const toucher = (d: string) => {
    setMessage(null);
    if (!debut || fin || d < debut) {
      setDebut(d);
      setFin(null);
    } else setFin(d);
  };

  const composer = () => {
    const objet = `Demande d’absence : ${nom}, ${debut === dernier ? chiffres(debut!) : `${chiffres(debut!)} au ${chiffres(dernier!)}`}`;
    const corps = [
      'Bonjour,', '', `Je souhaite poser une absence ${periode(debut!, dernier!)}.`, '',
      `Agent : ${nom}`, `Début : ${chiffres(debut!)}`, `Fin incluse : ${chiffres(dernier!)}`, `Motif : ${motif}`, `Jours ouvrés : ${ouvres.length}`,
      ...(note.trim() ? ['', `Précision : ${note.trim()}`] : []), '', 'Merci,', nom,
    ].join('\r\n');
    return { objet, corps };
  };
  const enregistrer = () => {
    ajouterDemande({ id: String(Date.now()), agent, motif, debut: debut!, fin: dernier!, creee: aujourdhui });
    setDebut(null);
    setFin(null);
    setNote('');
  };

  const parMail = async () => {
    const { objet, corps } = composer();
    try {
      await Linking.openURL(`mailto:${encodeURIComponent(adresse).replace('%40', '@')}?subject=${encodeURIComponent(objet)}&body=${encodeURIComponent(corps)}`);
      ecrire('mail', adresse);
      enregistrer();
      setMessage('Ta demande est écrite dans ta messagerie. Appuie sur Envoyer là-bas pour la transmettre.');
    } catch {
      setMessage('Aucune messagerie trouvée sur ce téléphone. Utilise « Envoyer autrement ».');
    }
  };
  const autrement = async () => {
    const { objet, corps } = composer();
    const texte = `${objet}\n\n${corps.replace(/\r/g, '')}`;
    try {
      if (Platform.OS === 'web' && !navigator.share) {
        await navigator.clipboard.writeText(texte);
        setMessage('Ta demande est copiée. Colle-la dans Teams, WhatsApp ou un SMS.');
      } else {
        const r = await Share.share({ message: texte });
        if (r.action === Share.dismissedAction) return;
        setMessage('Termine l’envoi dans l’application que tu as choisie.');
      }
      enregistrer();
    } catch {
      setMessage('L’envoi n’a pas abouti. Ta demande est toujours là, réessaie.');
    }
  };

  const miennes = demandes.filter((d) => d.agent === agent);
  return (
    <ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled">
      <Text style={s.titre} accessibilityRole="header">Demander une absence</Text>

      <Text style={commun.soustitre}>Motif</Text>
      <View style={s.motifs}>
        {MOTIFS.map((m) => (
          <Pressable key={m} onPress={() => setMotif(m)} style={[s.motif, m === motif && s.motifActif]} accessibilityRole="radio" accessibilityState={{ checked: m === motif }}>
            <Text style={[s.motifTexte, m === motif && { color: C.blanc }]}>{m}</Text>
          </Pressable>
        ))}
      </View>

      <Text style={commun.soustitre}>Dates</Text>
      <Text style={commun.aide}>{!debut ? 'Touche le premier jour d’absence.' : !fin ? 'Touche le dernier jour, ou envoie pour un seul jour.' : 'Touche un jour pour recommencer.'}</Text>
      <Calendrier planning={planning} agent={agent} min={aujourdhui} debut={debut} fin={dernier} toucher={toucher} />
      {debut && dernier && (
        <Text style={s.recap}>
          {majuscule(periode(debut, dernier))}
          {pret ? `, ${ouvres.length} jour${ouvres.length > 1 ? 's' : ''} ouvré${ouvres.length > 1 ? 's' : ''}` : ' : aucun jour travaillé dans cette période'}
        </Text>
      )}

      <Text style={commun.soustitre}>Précision (facultatif)</Text>
      <TextInput style={s.note} value={note} onChangeText={setNote} multiline maxLength={300} placeholder="Exemple : matin seulement" placeholderTextColor={C.gris} accessibilityLabel="Précision, facultatif" />
      <Text style={commun.aide}>N’indique pas de raison médicale ici.</Text>

      <Text style={commun.soustitre}>E-mail du destinataire</Text>
      <TextInput
        style={s.mail} value={mail} onChangeText={setMail} placeholder="prenom.nom@exemple.fr" placeholderTextColor={C.gris} keyboardType="email-address"
        autoCapitalize="none" autoCorrect={false} autoComplete="email" accessibilityLabel="E-mail du destinataire"
      />
      <Text style={commun.aide}>{adresse && !mailValide ? 'Cette adresse est incomplète.' : 'Ton téléphone la retient pour la prochaine fois.'}</Text>

      <Pressable style={[commun.bouton, !(pret && mailValide) && commun.inactif]} disabled={!(pret && mailValide)} onPress={parMail} accessibilityRole="button"><Text style={commun.boutonTexte}>Envoyer par e-mail</Text></Pressable>
      <Pressable style={[commun.second, !pret && commun.inactif]} disabled={!pret} onPress={autrement} accessibilityRole="button"><Text style={commun.secondTexte}>Envoyer autrement</Text></Pressable>
      {message && <Text style={s.message} accessibilityRole="alert">{message}</Text>}

      {miennes.length > 0 && (
        <View style={{ marginTop: 14 }}>
          <Text style={commun.soustitre}>Mes demandes</Text>
          {miennes.map((d) => {
            const ok = auPlanning(planning, d);
            return (
              <View key={d.id} style={s.demande}>
                <Text style={commun.texte}>{d.motif} {periode(d.debut, d.fin)}</Text>
                <Text style={[s.etat, ok && { color: '#0B6B50' }]}>{ok ? 'Validée : elle est au planning' : 'En attente : pas encore au planning'}</Text>
                <Pressable onPress={() => retirer(d.id)} style={s.retirer} accessibilityRole="button" accessibilityLabel={`Retirer de la liste : ${d.motif} ${periode(d.debut, d.fin)}`}><Text style={s.lien}>Retirer de la liste</Text></Pressable>
              </View>
            );
          })}
        </View>
      )}
    </ScrollView>
  );
}

function Calendrier({ planning, agent, min, debut, fin, toucher }: { planning: Planning; agent: string; min: string; debut: string | null; fin: string | null; toucher: (d: string) => void }) {
  const [mois, setMois] = useState(min.slice(0, 7));
  const premier = `${mois}-01`;
  const decaler = (n: number) => {
    const d = date(premier);
    d.setMonth(d.getMonth() + n);
    setMois(iso(d).slice(0, 7));
  };
  const cases: (string | null)[] = Array((date(premier).getDay() + 6) % 7).fill(null);
  for (let d = premier; d.startsWith(mois); d = ajouter(d, 1)) cases.push(d);
  while (cases.length % 7) cases.push(null);
  const semaines = Array.from({ length: cases.length / 7 }, (_, i) => cases.slice(i * 7, i * 7 + 7));
  const bloque = mois <= min.slice(0, 7);
  return (
    <View>
      <View style={s.moisLigne}>
        <Pressable onPress={() => decaler(-1)} disabled={bloque} style={[s.fleche, bloque && commun.inactif]} accessibilityRole="button" accessibilityLabel="Mois précédent"><Text style={s.flecheTexte}>‹</Text></Pressable>
        <Text style={commun.soustitre} accessibilityLiveRegion="polite">{majuscule(MOIS[Number(mois.slice(5)) - 1])} {mois.slice(0, 4)}</Text>
        <Pressable onPress={() => decaler(1)} style={s.fleche} accessibilityRole="button" accessibilityLabel="Mois suivant"><Text style={s.flecheTexte}>›</Text></Pressable>
      </View>
      <View style={s.semaine}>{['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'].map((x) => <Text key={x} style={s.enTete}>{x}</Text>)}</View>
      {semaines.map((sem, i) => (
        <View key={i} style={s.semaine}>
          {sem.map((d, k) => {
            if (!d) return <View key={k} style={s.case} />;
            const statut = journee(planning, agent, d)?.[0];
            const ferme = weekend(d) || statut === 'Férié';
            const pose = !!statut && !['Présent', 'Férié', 'Onboarding'].includes(statut);
            const passe = d < min;
            const pris = !!debut && !!fin && d >= debut && d <= fin;
            return (
              <Pressable key={k} disabled={passe} onPress={() => toucher(d)} style={[s.case, pose && s.pose, pris && s.pris]} accessibilityRole="button" accessibilityState={{ selected: pris, disabled: passe }} accessibilityLabel={`${jourLong(d)}${statut && statut !== 'Présent' ? `, ${statut}` : ''}`}>
                <Text style={[s.caseTexte, ferme && { color: '#6B7C83', fontFamily: F.texte }, passe && { color: '#B4C0C4' }, pris && { color: C.blanc }]}>{Number(d.slice(8))}</Text>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  page: { padding: 20, paddingBottom: 40, gap: 12, backgroundColor: C.blanc, flexGrow: 1 },
  titre: { fontFamily: F.titre, fontSize: 30, lineHeight: 36, color: C.encre },
  message: { fontFamily: F.fort, fontSize: 17, lineHeight: 24, color: C.encre, backgroundColor: C.jaune, padding: 14, borderRadius: 6 },
  motifs: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  motif: { minHeight: 46, paddingHorizontal: 16, justifyContent: 'center', borderRadius: 6, borderWidth: 2, borderColor: C.petrole },
  motifActif: { backgroundColor: C.petrole },
  motifTexte: { fontFamily: F.fort, fontSize: 17, color: C.petrole },
  moisLigne: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  fleche: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  flecheTexte: { fontFamily: F.fort, fontSize: 32, lineHeight: 36, color: C.petrole },
  semaine: { flexDirection: 'row' },
  enTete: { flex: 1, textAlign: 'center', fontFamily: F.texte, fontSize: 14, color: C.gris, paddingBottom: 4 },
  case: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center', marginBottom: 2 },
  caseTexte: { fontFamily: F.fort, fontSize: 17, color: C.encre },
  pose: { borderBottomWidth: 4, borderBottomColor: C.jaune },
  pris: { backgroundColor: C.petrole },
  recap: { fontFamily: F.fort, fontSize: 17, lineHeight: 24, color: C.encre },
  note: { ...StyleSheet.flatten(commun.texte), minHeight: 72, borderWidth: 2, borderColor: C.trait, borderRadius: 6, padding: 12, textAlignVertical: 'top' },
  mail: { ...StyleSheet.flatten(commun.texte), minHeight: 52, borderWidth: 2, borderColor: C.trait, borderRadius: 6, paddingHorizontal: 12 },
  demande: { borderTopWidth: 1, borderTopColor: C.trait, paddingTop: 12, marginTop: 12 },
  etat: { fontFamily: F.fort, fontSize: 16, color: '#8A4B00', marginTop: 2 },
  retirer: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  lien: { fontFamily: F.texte, fontSize: 15, color: C.gris, textDecorationLine: 'underline' },
});
