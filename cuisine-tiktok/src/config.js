// Réglages communs. Modifier ici l'adresse affichée et le texte du bouton, puis relancer le rendu.
export const VIDEO = { width: 1080, height: 1920, fps: 30 };

export const BRAND = {
  url: "ma-cuisine-de-a-a-z.netlify.app",
  ctaButton: "Lien dans ma bio",
};

// Voix off ElevenLabs (modèle multilingue). Changer l'id pour une autre voix française de ta bibliothèque.
export const VOICE = {
  id: "pNInz6obpgDQGcFmaJgB",
  model: "eleven_multilingual_v2",
  settings: { stability: 0.45, similarity_boost: 0.8, style: 0.35, use_speaker_boost: true, speed: 1.08 },
};
