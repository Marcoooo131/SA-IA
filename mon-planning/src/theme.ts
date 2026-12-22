import { StyleSheet } from 'react-native';

export const C = {
  petrole: '#12303B',
  petroleClair: '#24505F',
  encre: '#0F2229',
  gris: '#4F636B',
  trait: '#D5DEE1',
  fond: '#F3F6F7',
  blanc: '#FFFFFF',
  jaune: '#FFD43B',
  rouge: '#C8102E',
};
export const F = {
  texte: 'AtkinsonHyperlegibleNext_400Regular',
  fort: 'AtkinsonHyperlegibleNext_600SemiBold',
  titre: 'AtkinsonHyperlegibleNext_800ExtraBold',
};
/** [bande, fond] par activité */
export const TEINTES: Record<string, [string, string]> = {
  IN: ['#1C62C4', '#DDE9FA'],
  OUT: ['#0B7F5F', '#D8F0E8'],
  MIX: ['#1C62C4', '#DDE9FA'],
  PAUSE: ['#FFD43B', '#FFD43B'],
  COACH: ['#7B46B5', '#EBE1F6'],
  ADMIN: ['#5C6E76', '#E4EAEC'],
  WEEK: ['#12303B', '#C9DADF'],
  WALL: ['#12303B', '#C9DADF'],
  ONBOARD: ['#B2500C', '#FBE6D7'],
  INTERNE: ['#5C6E76', '#E4EAEC'],
};

export const commun = StyleSheet.create({
  bouton: { backgroundColor: C.rouge, minHeight: 54, borderRadius: 6, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  boutonTexte: { fontFamily: F.fort, fontSize: 18, color: C.blanc },
  second: { minHeight: 50, borderRadius: 6, borderWidth: 2, borderColor: C.petrole, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  secondTexte: { fontFamily: F.fort, fontSize: 17, color: C.petrole },
  inactif: { opacity: 0.4 },
  texte: { fontFamily: F.texte, fontSize: 17, lineHeight: 24, color: C.encre },
  soustitre: { fontFamily: F.fort, fontSize: 18, color: C.encre },
  aide: { fontFamily: F.texte, fontSize: 15, lineHeight: 21, color: C.gris },
});
