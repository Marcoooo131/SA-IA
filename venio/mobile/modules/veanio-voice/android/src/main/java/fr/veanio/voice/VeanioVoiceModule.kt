package fr.veanio.voice

import android.Manifest
import android.app.ActivityManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.speech.RecognitionListener
import android.speech.RecognitionService
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.speech.tts.Voice
import android.util.Log
import androidx.core.content.ContextCompat
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.Locale

/**
 * Écouter et parler avec les services vocaux du téléphone (le plus souvent ceux de Google). Le son ne passe jamais par Veanio : seul
 * le texte compris en sort. Le micro ne s'ouvre que sur demande, et se ferme dès que l'application n'est plus à l'écran.
 */
class VeanioVoiceModule : Module() {
  private val context: Context get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()
  private val main = Handler(Looper.getMainLooper())

  private var ear: SpeechRecognizer? = null
  private var listening = 0            // l'écoute en cours ; ce que dit une écoute précédente est ignoré
  private var voice: TextToSpeech? = null
  private var ready: Boolean? = null   // null : la voix se prépare
  private val waiting = mutableListOf<(Boolean) -> Unit>()

  override fun definition() = ModuleDefinition {
    Name("VeanioVoice")
    Events("onVoice")

    AsyncFunction("listen") { id: Int -> listen(id) }.runOnQueue(Queues.MAIN)
    AsyncFunction("finish") { id: Int -> if (id == listening) ear?.stopListening() }.runOnQueue(Queues.MAIN)
    AsyncFunction("drop") { drop() }.runOnQueue(Queues.MAIN)
    AsyncFunction("say") { id: Int, text: String -> say(id, text) }.runOnQueue(Queues.MAIN)
    AsyncFunction("hush") { hush() }.runOnQueue(Queues.MAIN)

    OnActivityEntersBackground {
      main.post {
        val id = listening   // même entre deux services (rien d'ouvert, mais un autre essai prévu) : plus aucune écoute ne démarre
        Log.i("VeanioVoix", if (id != 0) "application quittée, l'écoute s'arrête" else "application quittée, aucune écoute")   // la page a pu la fermer juste avant
        if (id != 0) { drop(); emit(id, "fin") }
        hush()
      }
    }
    OnDestroy {
      main.post { drop(); voice?.shutdown(); voice = null; ready = null }
    }
  }

  private fun emit(id: Int, type: String, vararg more: Pair<String, Any?>) {
    runCatching { sendEvent("onVoice", mapOf("id" to id, "type" to type, *more)) }
  }

  // ------------------------------------------------------------------ écouter

  private fun drop() {
    if (listening != 0 || ear != null) Log.i("VeanioVoix", "micro fermé")
    listening = 0
    ear?.let { e -> ear = null; runCatching { e.cancel() }; runCatching { e.destroy() } }
  }

  private fun listen(id: Int) {
    drop()
    hush()
    listening = id
    if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
      emit(id, "erreur", "cause" to "app-micro")
      return
    }
    if (away()) {   // demandée juste avant de quitter l'application : trop tard, le micro reste fermé
      drop()
      emit(id, "fin")
      return
    }
    val services = services()
    if (services.isEmpty()) emit(id, "erreur", "cause" to "app-service") else open(id, services)
  }

  /** L'application n'est plus à l'écran (une fenêtre du téléphone posée devant, comme une autorisation, ne compte pas). */
  private fun away(): Boolean {
    val now = ActivityManager.RunningAppProcessInfo()
    ActivityManager.getMyMemoryState(now)
    return now.importance > ActivityManager.RunningAppProcessInfo.IMPORTANCE_VISIBLE
  }

  /** Le service choisi dans les réglages du téléphone (null), puis ceux de Google s'ils sont installés. */
  private fun services(): List<ComponentName?> {
    val found = context.packageManager.queryIntentServices(Intent(RecognitionService.SERVICE_INTERFACE), 0).mapNotNull { it.serviceInfo }
    val known = VoiceRules.KNOWN.mapNotNull { p -> found.firstOrNull { it.packageName == p }?.let { ComponentName(it.packageName, it.name) } }
    return (if (SpeechRecognizer.isRecognitionAvailable(context)) listOf(null) else emptyList<ComponentName?>()) + known
  }

  private fun open(id: Int, services: List<ComponentName?>) {
    val service = services.first()
    val r = if (service == null) SpeechRecognizer.createSpeechRecognizer(context) else SpeechRecognizer.createSpeechRecognizer(context, service)
    ear = r
    r.setRecognitionListener(Listener(id, r, services.drop(1)))
    r.startListening(
      Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
        .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
        .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "fr-FR")
        .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
        .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
        .putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, context.packageName),
    )
  }

  private inner class Listener(private val id: Int, private val mine: SpeechRecognizer, private val others: List<ComponentName?>) : RecognitionListener {
    private var began = false
    private var over = false
    private var shown = 0L
    private val live get() = !over && ear === mine && listening == id

    private fun end(then: () -> Unit) {
      if (!live) return
      over = true
      drop()
      then()
    }
    private fun text(b: Bundle?): String? = b?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()?.trim()?.ifEmpty { null }

    override fun onReadyForSpeech(params: Bundle?) { if (live) { began = true; emit(id, "ecoute") } }
    override fun onBeginningOfSpeech() { if (live) emit(id, "son", "niveau" to 0.7) }
    override fun onRmsChanged(rmsdB: Float) {
      val now = SystemClock.uptimeMillis()
      if (live && now - shown > 90) { shown = now; emit(id, "son", "niveau" to VoiceRules.level(rmsdB)) }
    }
    override fun onPartialResults(partialResults: Bundle?) { if (live) text(partialResults)?.let { emit(id, "texte", "texte" to it) } }
    override fun onResults(results: Bundle?) {
      val said = text(results)
      end { if (said != null) emit(id, "texte", "texte" to said); emit(id, "fin") }
    }
    override fun onError(error: Int) {
      val cause = VoiceRules.cause(error, began)
      if (live && others.isNotEmpty() && VoiceRules.tryNext(cause, began)) {
        over = true
        drop()
        listening = id
        main.postDelayed({ if (listening == id && ear == null) open(id, others) }, 150)
        return
      }
      end { if (cause == "fin") emit(id, "fin") else emit(id, "erreur", "cause" to cause) }
    }
    override fun onEndOfSpeech() {}
    override fun onBufferReceived(buffer: ByteArray?) {}
    override fun onEvent(eventType: Int, params: Bundle?) {}
  }

  // ------------------------------------------------------------------ parler

  private fun hush() { runCatching { voice?.stop() } }

  private fun say(id: Int, text: String) {
    prepare { ok ->
      // Sans voix française, rien n'est dit : la réponse reste à l'écran et la conversation continue.
      if (!ok || voice?.speak(text.take(TextToSpeech.getMaxSpeechInputLength() - 1), TextToSpeech.QUEUE_FLUSH, Bundle(), "$id") != TextToSpeech.SUCCESS) emit(id, "dit")
    }
  }

  private fun prepare(then: (Boolean) -> Unit) {
    ready?.let { then(it); return }
    waiting += then
    if (voice != null) return
    voice = TextToSpeech(context) { status ->
      main.post {
        val v = voice
        val ok = status == TextToSpeech.SUCCESS && v != null && v.setLanguage(Locale.FRANCE) >= TextToSpeech.LANG_AVAILABLE
        if (ok) {
          best(v!!)?.let { v.voice = it }
          v.setSpeechRate(1.06f)
          v.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            private fun tell(key: String?, type: String) { key?.toIntOrNull()?.let { emit(it, type) } }
            override fun onStart(utteranceId: String?) = tell(utteranceId, "parle")
            override fun onRangeStart(utteranceId: String?, start: Int, end: Int, frame: Int) = tell(utteranceId, "parle")
            override fun onDone(utteranceId: String?) { Log.i("VeanioVoix", "phrase dite"); tell(utteranceId, "dit") }
            override fun onStop(utteranceId: String?, interrupted: Boolean) = tell(utteranceId, "dit")
            @Deprecated("Remplacée par la version avec un code d'erreur")
            override fun onError(utteranceId: String?) = tell(utteranceId, "dit")
            override fun onError(utteranceId: String?, errorCode: Int) = tell(utteranceId, "dit")
          })
        }
        Log.i("VeanioVoix", if (ok) "voix prête : ${v?.voice?.name}" else "pas de voix française sur ce téléphone")
        ready = ok
        waiting.toList().also { waiting.clear() }.forEach { it(ok) }
      }
    }
  }

  /** La voix française déjà installée la plus naturelle, sans dépendre du réseau. */
  private fun best(v: TextToSpeech): Voice? = runCatching {
    v.voices.filter { it.locale.language == "fr" && !it.isNetworkConnectionRequired && TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED !in it.features.orEmpty() }
      .maxByOrNull { it.quality + if (it.locale.country == "FR") 50 else 0 }
  }.getOrNull()
}
