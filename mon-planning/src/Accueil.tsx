import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { Planning } from './planning';
import { C, commun, F } from './theme';

export function SaisieCode({ valider, erreur, occupe }: { valider: (code: string) => void; erreur: string | null; occupe: boolean }) {
  const [code, setCode] = useState('');
  return (
    <ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled">
      <Text style={s.titre} accessibilityRole="header">Mon planning</Text>
      <Text style={s.intro}>Entre le code de l’équipe. Tu n’auras à le faire qu’une fois.</Text>
      <TextInput
        style={s.champ} value={code} onChangeText={setCode} placeholder="XXXX-XXXX-XXXX" placeholderTextColor={C.gris}
        autoCapitalize="characters" autoCorrect={false} autoComplete="off" accessibilityLabel="Code de l’équipe"
        onSubmitEditing={() => valider(code)} returnKeyType="go"
      />
      {erreur && <Text style={s.erreur} accessibilityRole="alert">{erreur}</Text>}
      <Pressable style={[commun.bouton, (occupe || !code.trim()) && commun.inactif]} disabled={occupe || !code.trim()} onPress={() => valider(code)} accessibilityRole="button">
        {occupe ? <ActivityIndicator color={C.blanc} /> : <Text style={commun.boutonTexte}>Voir mon planning</Text>}
      </Pressable>
    </ScrollView>
  );
}

export function ChoixAgent({ planning, choisir }: { planning: Planning; choisir: (id: string) => void }) {
  const services = [...new Set(Object.values(planning.agents).map((a) => a.service))];
  return (
    <ScrollView contentContainerStyle={s.page}>
      <Text style={s.titre} accessibilityRole="header">Qui es-tu ?</Text>
      {services.map((service) => (
        <View key={service} style={{ gap: 8 }}>
          <Text style={s.service}>{service}</Text>
          {Object.entries(planning.agents).filter(([, a]) => a.service === service).map(([id, a]) => (
            <Pressable key={id} style={({ pressed }) => [s.nom, pressed && { backgroundColor: C.jaune }]} onPress={() => choisir(id)} accessibilityRole="button">
              <Text style={s.nomTexte}>{a.nom}</Text>
            </Pressable>
          ))}
        </View>
      ))}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  page: { flexGrow: 1, justifyContent: 'center', padding: 24, gap: 18 },
  titre: { fontFamily: F.titre, fontSize: 38, lineHeight: 44, color: C.blanc },
  intro: { fontFamily: F.texte, fontSize: 18, lineHeight: 26, color: C.blanc },
  champ: { fontFamily: F.fort, fontSize: 22, letterSpacing: 1, minHeight: 58, borderRadius: 6, backgroundColor: C.blanc, color: C.encre, paddingHorizontal: 16 },
  erreur: { fontFamily: F.fort, fontSize: 16, lineHeight: 22, color: C.jaune },
  service: { fontFamily: F.fort, fontSize: 17, color: C.jaune },
  nom: { minHeight: 52, borderRadius: 6, backgroundColor: C.blanc, justifyContent: 'center', paddingHorizontal: 16 },
  nomTexte: { fontFamily: F.fort, fontSize: 19, color: C.encre },
});
