package fr.veanio.voice

import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.speech.RecognitionService
import android.speech.SpeechRecognizer
import android.util.Log

/**
 * Essais seulement : tient lieu de service vocal sur l'émulateur, qui n'a pas de micro. « Entend », une par écoute, les phrases du
 * réglage système `veanio_essai_phrase` (« Ferme_demain|oui ») ; « erreur:9 » produit cette erreur, « attente » écoute sans fin. Jamais dans l'application publiée.
 */
class EssaiRecognitionService : RecognitionService() {
  private val main = Handler(Looper.getMainLooper())

  override fun onStartListening(intent: Intent, on: Callback) {
    val script = Settings.Global.getString(contentResolver, "veanio_essai_phrase").orEmpty()
    if (script != last) { last = script; turn = 0 }
    val said = script.split('|').getOrElse(turn++) { "" }.replace('_', ' ')
    Log.i("VeanioEssai", "écoute $turn : « $said »")
    fun heard(text: String) = Bundle().apply { putStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION, arrayListOf(text)) }
    if (said.startsWith("erreur:")) { main.postDelayed({ on.error(said.removePrefix("erreur:").trim().toInt()) }, 300); return }
    main.postDelayed({ on.readyForSpeech(Bundle()) }, 200)
    if (said == "attente") return      // écoute sans fin, jusqu'à ce que l'application referme le micro
    if (said.isEmpty()) { main.postDelayed({ on.error(SpeechRecognizer.ERROR_SPEECH_TIMEOUT) }, 1500); return }
    main.postDelayed({ on.beginningOfSpeech(); on.rmsChanged(6f) }, 500)
    main.postDelayed({ on.partialResults(heard(said.substringBefore(' '))) }, 900)
    main.postDelayed({ on.endOfSpeech(); on.results(heard(said)) }, 2200)
  }

  override fun onCancel(on: Callback) {
    main.removeCallbacksAndMessages(null)
    Log.i("VeanioEssai", "micro refermé par l'application")
  }
  override fun onStopListening(on: Callback) {}

  private companion object { var last = ""; var turn = 0 }
}
