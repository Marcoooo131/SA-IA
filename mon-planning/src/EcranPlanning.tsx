import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ajouter, duree, heure, iso, jourCourt, jourLong, majuscule, minuteDuJour } from './dates';
import { bornes, journee, joursProposes, pause, prochainJourTravaille, type Journee, type Planning, type Segment } from './planning';
import { C, commun, F, TEINTES } from './theme';

type Props = {
  planning: Planning; agent: string; maintenant: Date; modifies: string[]; vu: () => void;
  rafraichir: () => void; occupe: boolean; horsLigne: boolean; maj: string;
};

export function EcranPlanning({ planning, agent, maintenant, modifies, vu, rafraichir, occupe, horsLigne, maj }: Props) {
  const aujourdhui = iso(maintenant);
  const [choisi, setChoisi] = useState<string | null>(null);
  const jours = joursProposes(planning, agent, aujourdhui);
  // Un jour choisi par « prochain jour travaillé » peut sortir de la liste ; un jour passé retombe sur aujourd'hui.
  const jour = choisi && choisi >= aujourdhui ? choisi : aujourdhui;
  const j = journee(planning, agent, jour);
  const premier = Object.keys(planning.jours).sort()[0];
  const nomJour = (d: string) => (d === aujourdhui ? 'Aujourd’hui' : d === ajouter(aujourdhui, 1) ? 'Demain' : majuscule(jourCourt(d)));

  return (
    <View style={{ flex: 1 }}>
      <View style={s.bandeau}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.bande}>
          {jours.map((d) => {
            const actif = d === jour;
            return (
              <Pressable key={d} onPress={() => setChoisi(d)} style={[s.jour, actif && s.jourActif]} accessibilityRole="button" accessibilityState={{ selected: actif }} accessibilityLabel={`${jourLong(d)}, ${resume(journee(planning, agent, d))}`}>
                <Text style={[s.jourNom, actif && { color: C.encre }]}>{nomJour(d)}{modifies.includes(d) ? ' *' : ''}</Text>
                <Text style={[s.jourHeures, actif && { color: C.encre }]}>{d < premier ? 'Pas planifié' : resume(journee(planning, agent, d))}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <ScrollView key={jour} contentContainerStyle={s.page} refreshControl={<RefreshControl refreshing={occupe} onRefresh={rafraichir} />}>
        {modifies.length > 0 && (
          <View style={s.modif} accessibilityRole="alert">
            <Text style={commun.soustitre}>Ton planning a changé</Text>
            {modifies.slice(0, 5).map((d) => (
              <Pressable key={d} onPress={() => setChoisi(d)} accessibilityRole="button" style={s.modifLigne}>
                <Text style={[commun.texte, { textDecorationLine: 'underline' }]}>{majuscule(jourLong(d))} : {resume(journee(planning, agent, d))}</Text>
              </Pressable>
            ))}
            {modifies.length > 5 && <Text style={commun.texte}>et {modifies.length - 5} {modifies.length > 6 ? 'autres jours' : 'autre jour'}</Text>}
            <Pressable onPress={vu} style={commun.second} accessibilityRole="button"><Text style={commun.secondTexte}>J’ai vu</Text></Pressable>
          </View>
        )}

        <Text style={s.date} accessibilityRole="header">{majuscule(jourLong(jour))}</Text>
        {j && j[1].length ? (
          <Jour planning={planning} j={j} minute={jour === aujourdhui ? minuteDuJour(maintenant) : null} />
        ) : (
          <Repos planning={planning} agent={agent} jour={jour} j={j} aller={setChoisi} />
        )}

        <Text style={[commun.aide, { marginTop: 24 }]}>
          {horsLigne ? 'Pas de connexion : dernière version enregistrée. ' : ''}Planning du {new Date(maj).toLocaleDateString('fr-FR')}.
        </Text>
        <Pressable onPress={rafraichir} disabled={occupe} style={s.actualiser} accessibilityRole="button">
          <Text style={s.lien}>{occupe ? 'Actualisation…' : 'Actualiser'}</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

function resume(j: Journee | null) {
  const b = bornes(j);
  return b ? `${court(b.debut)} à ${court(b.fin)}` : j ? j[0] : 'Repos';
}
const court = (m: number) => (m % 60 ? heure(m) : `${m / 60}h`);

function Jour({ planning, j, minute }: { planning: Planning; j: Journee; minute: number | null }) {
  const { debut, fin } = bornes(j)!;
  const p = pause(j);
  const nom = (x: Segment) => planning.activites[x[2]] ?? x[2];
  const i = minute === null ? -1 : j[1].findIndex((x) => minute >= x[0] && minute < x[1]);
  let direct: string | null = null;
  if (minute !== null) {
    if (minute < debut) direct = `Tu commences à ${heure(debut)} : ${nom(j[1][0]).toLowerCase()}.`;
    else if (minute >= fin) direct = 'Ta journée est terminée.';
    else {
      const suite = j[1][i + 1];
      direct = `En ce moment : ${nom(j[1][i]).toLowerCase()}. ${suite ? `À ${heure(suite[0])} : ${nom(suite).toLowerCase()}.` : `Fin à ${heure(fin)}.`}`;
    }
  }
  return (
    <View>
      <Text style={s.horaires} adjustsFontSizeToFit numberOfLines={1}>{heure(debut)} à {heure(fin)}</Text>
      {direct && <Text style={s.direct}>{direct}</Text>}
      {p && (
        <View style={s.pause} accessible accessibilityLabel={`Pause déjeuner, début ${heure(p[0])}, fin ${heure(p[1])}`}>
          <Text style={s.pauseTitre}>Pause déjeuner</Text>
          <View style={s.pauseHeures}>
            <View><Text style={s.pauseMot}>Début</Text><Text style={s.pauseHeure}>{heure(p[0])}</Text></View>
            <View><Text style={s.pauseMot}>Fin</Text><Text style={s.pauseHeure}>{heure(p[1])}</Text></View>
          </View>
        </View>
      )}
      <Text style={[commun.soustitre, { marginTop: 26, marginBottom: 12 }]}>Changements de la journée</Text>
      {j[1].map((x, n) => {
        const [bande, fond] = TEINTES[x[2]] ?? TEINTES.ADMIN;
        const h = Math.max(38, (x[1] - x[0]) * 0.8);
        return (
          <View key={x[0]} style={[s.ligne, { height: h }, n === i && { zIndex: 1 }]} accessible accessibilityLabel={`${heure(x[0])} à ${heure(x[1])}, ${nom(x)}${n === i ? ', en ce moment' : ''}`}>
            <Text style={s.heure}>{heure(x[0])}</Text>
            <View style={[s.bloc, { backgroundColor: fond, borderLeftColor: bande }]}>
              <Text style={s.blocNom}>{nom(x)}</Text>
              <Text style={s.blocDuree}>{duree(x[1] - x[0])}</Text>
              {n === i && minute !== null && <View style={[s.curseur, { top: ((minute - x[0]) / (x[1] - x[0])) * (h - 2) - 9 }]} />}
            </View>
          </View>
        );
      })}
      <View style={s.ligne}>
        <Text style={s.heure}>{heure(fin)}</Text>
        <Text style={s.finTexte}>Fin de journée</Text>
      </View>
    </View>
  );
}

function Repos({ planning, agent, jour, j, aller }: { planning: Planning; agent: string; jour: string; j: Journee | null; aller: (d: string) => void }) {
  const premier = Object.keys(planning.jours).sort()[0];
  const suivant = prochainJourTravaille(planning, agent, jour);
  return (
    <View style={{ gap: 14 }}>
      <Text style={s.horaires}>{j ? j[0] : jour < premier ? 'Pas encore de planning' : 'Repos'}</Text>
      {!j && jour < premier && <Text style={commun.texte}>Le planning commence le {jourLong(premier)}.</Text>}
      {suivant && (
        <>
          <Text style={commun.texte}>Prochain jour travaillé : {jourLong(suivant)}, de {resume(journee(planning, agent, suivant))}.</Text>
          <Pressable style={commun.second} onPress={() => aller(suivant)} accessibilityRole="button"><Text style={commun.secondTexte}>Voir ce jour</Text></Pressable>
        </>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  bandeau: { backgroundColor: C.petrole },
  bande: { paddingHorizontal: 12, paddingBottom: 12, gap: 6 },
  jour: { minHeight: 56, paddingHorizontal: 14, justifyContent: 'center', borderRadius: 6 },
  jourActif: { backgroundColor: C.blanc },
  jourNom: { fontFamily: F.fort, fontSize: 17, color: C.blanc },
  jourHeures: { fontFamily: F.texte, fontSize: 15, color: '#C9DADF' },
  page: { padding: 20, paddingBottom: 36, backgroundColor: C.blanc, flexGrow: 1 },
  date: { fontFamily: F.fort, fontSize: 18, color: C.gris },
  horaires: { fontFamily: F.titre, fontSize: 40, lineHeight: 48, color: C.encre, letterSpacing: -0.5 },
  direct: { fontFamily: F.texte, fontSize: 18, lineHeight: 25, color: C.encre, marginTop: 2 },
  pause: { backgroundColor: C.jaune, marginTop: 16, marginHorizontal: -20, paddingHorizontal: 20, paddingVertical: 14 },
  pauseTitre: { fontFamily: F.fort, fontSize: 18, color: C.encre },
  pauseHeures: { flexDirection: 'row', gap: 44, marginTop: 6 },
  pauseMot: { fontFamily: F.texte, fontSize: 16, color: C.encre },
  pauseHeure: { fontFamily: F.titre, fontSize: 34, lineHeight: 40, color: C.encre },
  ligne: { flexDirection: 'row' },
  heure: { width: 62, fontFamily: F.fort, fontSize: 17, lineHeight: 20, color: C.encre },
  bloc: { flex: 1, marginBottom: 2, borderLeftWidth: 6, paddingHorizontal: 12, paddingTop: 6, flexDirection: 'row', justifyContent: 'space-between' },
  blocNom: { fontFamily: F.fort, fontSize: 17, lineHeight: 22, color: C.encre },
  blocDuree: { fontFamily: F.texte, fontSize: 15, lineHeight: 22, color: C.encre },
  curseur: { position: 'absolute', left: -12, width: 18, height: 18, borderRadius: 9, borderWidth: 3, borderColor: C.blanc, backgroundColor: C.rouge },
  finTexte: { fontFamily: F.texte, fontSize: 17, lineHeight: 20, color: C.gris },
  modif: { borderWidth: 3, borderColor: C.rouge, borderRadius: 6, padding: 14, gap: 6, marginBottom: 20 },
  modifLigne: { minHeight: 44, justifyContent: 'center' },
  actualiser: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  lien: { fontFamily: F.fort, fontSize: 16, color: C.petrole, textDecorationLine: 'underline' },
});
