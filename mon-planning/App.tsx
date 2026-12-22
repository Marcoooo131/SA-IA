import { AtkinsonHyperlegibleNext_400Regular } from '@expo-google-fonts/atkinson-hyperlegible-next/400Regular';
import { AtkinsonHyperlegibleNext_600SemiBold } from '@expo-google-fonts/atkinson-hyperlegible-next/600SemiBold';
import { AtkinsonHyperlegibleNext_800ExtraBold } from '@expo-google-fonts/atkinson-hyperlegible-next/800ExtraBold';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, BackHandler, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { ChoixAgent, SaisieCode } from './src/Accueil';
import { iso } from './src/dates';
import { EcranAbsence } from './src/EcranAbsence';
import { EcranPlanning } from './src/EcranPlanning';
import { joursModifies, type Demande, type Planning } from './src/planning';
import { deriver, ecrire, lire, ouvrir, telecharger, type Fichier } from './src/stockage';
import { C, F } from './src/theme';

type Etat = { planning: Planning; maj: string };

export default function App() {
  const [polices, erreurPolices] = useFonts({ AtkinsonHyperlegibleNext_400Regular, AtkinsonHyperlegibleNext_600SemiBold, AtkinsonHyperlegibleNext_800ExtraBold });
  const [pret, setPret] = useState(false);
  const [etat, setEtat] = useState<Etat | null>(null);
  const [agent, setAgent] = useState<string | null>(null);
  const [onglet, setOnglet] = useState<'planning' | 'absence'>('planning');
  const [demandes, setDemandes] = useState<Demande[]>([]);
  const [modifies, setModifies] = useState<string[]>([]);
  const [occupe, setOccupe] = useState(false);
  const [horsLigne, setHorsLigne] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [maintenant, setMaintenant] = useState(() => new Date());
  // Valeurs courantes lues par les appels réseau, qui se terminent après un changement d'écran
  const ref = useRef<{ cle: string | null; agent: string | null; etat: Etat | null; modifies: string[]; enCours: boolean }>({ cle: null, agent: null, etat: null, modifies: [], enCours: false });

  const poserEtat = (e: Etat | null) => { ref.current.etat = e; setEtat(e); };
  const poserAgent = (a: string | null) => { ref.current.agent = a; setAgent(a); ecrire('agent', a); };
  const poserModifies = (m: string[]) => { ref.current.modifies = m; setModifies(m); ecrire('modifies', m); };

  const recevoir = useCallback((f: Fichier, cle: string) => {
    const planning = ouvrir(f, cle);
    const r = ref.current;
    const jour = iso(new Date());
    if (r.etat && r.agent && r.etat.maj !== f.maj) {
      const nouveaux = joursModifies(r.etat.planning, planning, r.agent, jour);
      poserModifies([...new Set([...r.modifies, ...nouveaux])].filter((d) => d >= jour).sort());
    }
    if (r.agent && !planning.agents[r.agent]) poserAgent(null);
    poserEtat({ planning, maj: f.maj });
    ecrire('fichier', f);
  }, []);

  const rafraichir = useCallback(async () => {
    const r = ref.current;
    if (!r.cle || r.enCours) return;
    r.enCours = true;
    setOccupe(true);
    try {
      const f = await telecharger();
      setHorsLigne(false);
      try {
        recevoir(f, r.cle);
      } catch {
        // Le code d'équipe a été changé : on redemande le nouveau.
        r.cle = null;
        ecrire('cle', null);
        poserEtat(null);
        setErreur('Le code de l’équipe a changé. Demande le nouveau à ton responsable.');
      }
    } catch {
      setHorsLigne(true);
    } finally {
      r.enCours = false;
      setOccupe(false);
    }
  }, [recevoir]);

  const valider = useCallback(async (code: string) => {
    setErreur(null);
    setOccupe(true);
    try {
      const f = await telecharger();
      const cle = await deriver(code, f);
      try {
        recevoir(f, cle);
        ref.current.cle = cle;
        await ecrire('cle', cle);
      } catch {
        setErreur('Ce code n’est pas le bon. Vérifie-le auprès de ton responsable.');
      }
    } catch {
      setErreur('Impossible de charger le planning. Vérifie ta connexion, puis réessaie.');
    } finally {
      setOccupe(false);
    }
  }, [recevoir]);

  useEffect(() => {
    (async () => {
      const [cle, fichier, a, d, m] = await Promise.all([lire<string>('cle'), lire<Fichier>('fichier'), lire<string>('agent'), lire<Demande[]>('demandes'), lire<string[]>('modifies')]);
      const r = ref.current;
      r.agent = a; setAgent(a);
      setDemandes(d ?? []);
      const jour = iso(new Date());
      r.modifies = (m ?? []).filter((x) => x >= jour); setModifies(r.modifies);
      if (cle && fichier) {
        try { recevoir(fichier, cle); r.cle = cle; } catch { /* copie illisible : on repart du code */ }
      }
      // Lien d'équipe : …/mon-planning/#XXXX-XXXX-XXXX (la partie après # n'est jamais envoyée au serveur)
      const duLien = Platform.OS === 'web' ? decodeURIComponent(window.location.hash.slice(1)) : '';
      if (!r.cle && duLien) await valider(duLien);
      setPret(true);
      if (r.cle && !duLien) rafraichir();
      else if (r.cle && fichier) rafraichir();
    })();
  }, [rafraichir, recevoir, valider]);

  useEffect(() => {
    const minuterie = setInterval(() => setMaintenant(new Date()), 20000);
    const retour = AppState.addEventListener('change', (x) => { if (x === 'active') { setMaintenant(new Date()); rafraichir(); } });
    return () => { clearInterval(minuterie); retour.remove(); };
  }, [rafraichir]);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const b = BackHandler.addEventListener('hardwareBackPress', () => { if (onglet === 'planning') return false; setOnglet('planning'); return true; });
    return () => b.remove();
  }, [onglet]);

  const poserDemandes = (d: Demande[]) => { setDemandes(d); ecrire('demandes', d); };

  let contenu;
  if (!pret || (!polices && !erreurPolices)) contenu = <View style={s.attente}><ActivityIndicator size="large" color={C.jaune} /></View>;
  else if (!etat) contenu = <SaisieCode valider={valider} erreur={erreur} occupe={occupe} />;
  else if (!agent) contenu = <ChoixAgent planning={etat.planning} choisir={(a) => { poserAgent(a); poserModifies([]); setOnglet('planning'); }} />;
  else {
    const { nom, service } = etat.planning.agents[agent];
    contenu = (
      <>
        <View style={s.tete}>
          <Text style={s.nom}>{nom}<Text style={s.service}>  {service}</Text></Text>
          <Pressable onPress={() => poserAgent(null)} style={s.changer} accessibilityRole="button"><Text style={s.changerTexte}>Ce n’est pas moi</Text></Pressable>
        </View>
        <View style={{ flex: 1, backgroundColor: C.blanc }}>
          {onglet === 'planning' ? (
            <EcranPlanning planning={etat.planning} maj={etat.maj} agent={agent} maintenant={maintenant} modifies={modifies} vu={() => poserModifies([])} rafraichir={rafraichir} occupe={occupe} horsLigne={horsLigne} />
          ) : (
            <EcranAbsence planning={etat.planning} agent={agent} aujourdhui={iso(maintenant)} demandes={demandes} ajouterDemande={(d) => poserDemandes([d, ...demandes])} retirer={(id) => poserDemandes(demandes.filter((d) => d.id !== id))} />
          )}
        </View>
        <View style={s.onglets} accessibilityRole="tablist">
          {([['planning', 'Mon planning'], ['absence', 'Demander une absence']] as const).map(([id, titre]) => (
            <Pressable key={id} onPress={() => setOnglet(id)} style={[s.onglet, id === 'absence' && { flex: 1.35 }, onglet === id && s.ongletActif]} accessibilityRole="tab" accessibilityState={{ selected: onglet === id }}>
              <Text style={[s.ongletTexte, onglet === id && { color: C.blanc }]}>{titre}</Text>
            </Pressable>
          ))}
        </View>
      </>
    );
  }
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <SafeAreaView style={s.app}>{contenu}</SafeAreaView>
    </SafeAreaProvider>
  );
}

const s = StyleSheet.create({
  app: { flex: 1, backgroundColor: C.petrole },
  attente: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  tete: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, minHeight: 56 },
  nom: { fontFamily: F.fort, fontSize: 20, color: C.blanc },
  service: { fontFamily: F.texte, fontSize: 16, color: '#C9DADF' },
  changer: { minHeight: 44, justifyContent: 'center' },
  changerTexte: { fontFamily: F.texte, fontSize: 15, color: '#C9DADF', textDecorationLine: 'underline' },
  onglets: { flexDirection: 'row', backgroundColor: C.petrole },
  onglet: { flex: 1, minHeight: 58, alignItems: 'center', justifyContent: 'center', borderTopWidth: 4, borderTopColor: C.petrole },
  ongletActif: { borderTopColor: C.jaune },
  ongletTexte: { fontFamily: F.fort, fontSize: 16, color: '#C9DADF' },
});
