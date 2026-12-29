package fr.veanio.voice

/** Ce qui se décide sans Android : testé seul (voir VoiceRulesTest). Les nombres sont ceux de SpeechRecognizer.ERROR_*. */
object VoiceRules {
  /** « fin » : personne n'a parlé, ce n'est pas une panne. Les autres mots sont ceux que le site explique (web/src/lib/voice.ts). */
  fun cause(error: Int, ready: Boolean): String = when (error) {
    1, 2, 10 -> "network"            // réseau absent ou lent, trop de demandes
    3 -> "audio-capture"
    6, 7 -> "fin"                    // silence, ou rien de compréhensible
    12, 13 -> "app-langue"           // le français manque sur le téléphone
    4, 11 -> if (ready) "network" else "app-service"
    5 -> if (ready) "fin" else "app-service"
    8 -> "app-occupe"
    else -> "app-service"            // 9 : le service vocal du téléphone n'a pas lui-même accès au micro
  }

  /** Une panne avant même d'avoir écouté vient du service choisi par le téléphone : un autre service peut réussir. */
  fun tryNext(cause: String, ready: Boolean) = !ready && cause in setOf("app-service", "app-langue", "app-occupe")

  /** Volume donné par Android, d'environ -2 à 10 dB, ramené entre 0 et 1 pour l'orbe. */
  fun level(db: Float): Double = ((db + 2f) / 12f).coerceIn(0f, 1f).toDouble()

  /** Services connus pour comprendre le français, essayés après celui du téléphone. */
  val KNOWN = listOf("com.google.android.googlequicksearchbox", "com.google.android.tts")
}
