package fr.veanio.calls

import java.security.MessageDigest

/** Décisions sans Android : elles se testent sur n'importe quel ordinateur (voir CallRulesTest). */
internal object CallRules {
  enum class Kind { MISSED, REJECTED, ANSWERED, OUTGOING, OTHER }

  /** Un SMS ne suit jamais un simple changement d'état du téléphone : seul le journal d'appels dit ce qui s'est passé. */
  fun kind(type: Int, durationSeconds: Long): Kind = when (type) {
    INCOMING -> Kind.ANSWERED          // décroché, même une seconde ; certains téléphones y rangent aussi un appel coupé : pas de SMS par prudence
    ANSWERED_ELSEWHERE -> Kind.ANSWERED
    OUTGOING -> Kind.OUTGOING
    MISSED -> if (durationSeconds > 0) Kind.ANSWERED else Kind.MISSED
    REJECTED -> Kind.REJECTED
    else -> Kind.OTHER                 // messagerie, numéro bloqué, type propre à un constructeur
  }

  /** Numéro utilisable, ou null si l'appelant le cache. Les anciens téléphones notent -1, -2 ou -3 dans ce cas. */
  fun number(raw: String?, presentation: Int): String? {
    val value = raw?.trim().orEmpty()
    if (presentation != PRESENTATION_ALLOWED || value.isEmpty() || value.startsWith("-")) return null
    return value.take(40)
  }

  /** Empreinte de l'appel : le même appel relu dix fois n'est traité qu'une fois. */
  fun key(at: Long, number: String?): String =
    MessageDigest.getInstance("SHA-256").digest("$at|${number.orEmpty()}".toByteArray()).joinToString("") { "%02x".format(it) }.take(32)

  /** 06 12 34 56 78, +33612345678 et 0033612345678 : la même personne. */
  fun samePerson(a: String?, b: String?): Boolean {
    val x = a?.filter(Char::isDigit).orEmpty()
    val y = b?.filter(Char::isDigit).orEmpty()
    if (x.length < 9 || y.length < 9) return x.isNotEmpty() && x == y
    return x.takeLast(9) == y.takeLast(9)
  }

  /** 06 •• •• 56 78 : ce que l'écran de diagnostic affiche, et tout ce qui reste d'un numéro une fois l'appel traité. */
  fun mask(number: String?): String {
    val digits = national(number ?: return "Numéro masqué")
    if (digits.length < 8) return "Numéro court"
    if (portuguese(digits)) return "${digits.take(3)} ••• ${digits.takeLast(3)}"
    return "${digits.take(2)} •• •• ${digits.takeLast(4).chunked(2).joinToString(" ")}"
  }

  /** 06 12 34 56 78 en France, 912 345 678 au Portugal ; les autres numéros restent tels quels. */
  fun local(number: String): String = national(number).let { if (it.length == 10) it.chunked(2).joinToString(" ") else if (portuguese(it)) it.chunked(3).joinToString(" ") else number }

  /** Neuf chiffres qui commencent par 2 (fixe), 3 ou 9 (mobile). */
  private fun portuguese(digits: String): Boolean = digits.length == 9 && digits[0] in "239"

  private fun national(number: String): String {
    val digits = number.filter(Char::isDigit)
    if (digits.length == 12 && digits.startsWith("351")) return digits.drop(3)
    if (digits.length == 14 && digits.startsWith("00351")) return digits.drop(5)
    return if (digits.length == 11 && digits.startsWith("33")) "0" + digits.drop(2) else if (digits.length == 13 && digits.startsWith("0033")) "0" + digits.drop(4) else digits
  }

  /** Durée de sonnerie, si le téléphone a sonné pendant que Veanio regardait et que c'était bien cet appel. */
  fun ringSeconds(callAt: Long, ringStart: Long, ringEnd: Long): Double? {
    if (ringStart <= 0 || ringEnd < ringStart || kotlin.math.abs(callAt - ringStart) > RING_MATCH_MS) return null
    return (ringEnd - ringStart) / 1000.0
  }

  enum class SmsOutcome { WAITING, SENT, RETRY, FAILED }

  /** Un message long part en plusieurs morceaux. On ne recommence que si aucun morceau n'est parti et que le réseau manquait. */
  fun smsOutcome(parts: Int, ok: Int, ko: Int, error: Int, tries: Int): SmsOutcome = when {
    ok + ko < parts -> SmsOutcome.WAITING
    ko == 0 -> SmsOutcome.SENT
    ok == 0 && error in NO_NETWORK && tries < RETRY_MINUTES.size -> SmsOutcome.RETRY
    else -> SmsOutcome.FAILED
  }

  /** Attente avant l'essai suivant, en millisecondes : 1, 2, 5, 15 puis 30 minutes. */
  fun retryDelay(tries: Int): Long = RETRY_MINUTES[(tries - 1).coerceIn(0, RETRY_MINUTES.lastIndex)] * 60_000L

  fun smsError(code: Int): String = when (code) {
    2, 9 -> "Mode avion ou réseau mobile coupé"
    4 -> "Pas de réseau mobile"
    5, 7, 8 -> "Envoi bloqué par le téléphone (trop de SMS ou refus)"
    6 -> "Numéro non autorisé par la carte SIM"
    -2 -> "Carte SIM absente ou service SMS indisponible"
    else -> "Refusé par l'opérateur (code $code)"
  }

  const val INCOMING = 1
  const val OUTGOING = 2
  const val MISSED = 3
  const val REJECTED = 5
  const val ANSWERED_ELSEWHERE = 7
  const val PRESENTATION_ALLOWED = 1
  private const val RING_MATCH_MS = 15_000L
  private val NO_NETWORK = setOf(2, 4, 9)
  private val RETRY_MINUTES = longArrayOf(1, 2, 5, 15, 30)
}
