package fr.veanio.calls

import android.content.Context
import android.util.Log
import org.json.JSONObject

/**
 * Le chemin d'un appel, du journal du téléphone jusqu'au SMS :
 *
 *   journal d'appels -> ASK -> Veanio décide -> READY -> SENDING -> résultat réel -> compte rendu à Veanio
 *
 * Chaque étape est écrite avant d'être faite. Le téléphone peut s'éteindre à n'importe quel moment : au réveil, le travail
 * reprend où il en était, et un SMS déjà confié au réseau n'est jamais renvoyé.
 */
internal object Engine {
  private const val TAG = "VeanioAppels"
  private const val OVERLAP_MS = 10 * 60_000L            // on relit un peu en arrière : un appel peut être noté en retard
  private const val FORGET_MS = 48 * 3_600_000L
  private const val SEND_WITHIN_MS = 2 * 3_600_000L      // au-delà, répondre à un appel n'a plus de sens
  private const val NO_RESULT_MS = 10 * 60_000L
  private const val FRESH_MS = 10_000L
  const val PING_EVERY_MS = 6 * 3_600_000L

  /** Prévient l'écran ouvert, s'il y en a un. */
  @Volatile var listener: (() -> Unit)? = null
  fun changed() { listener?.invoke() }

  data class Result(val offline: Boolean, val nextWake: Long)

  /** Lit le journal. Rend le nombre d'appels nouveaux. */
  @Synchronized fun scan(context: Context): Int {
    val store = Store.of(context)
    val phone = Phone(context)
    store[Store.CHECKED] = "${System.currentTimeMillis()}"
    if (!store.armed || !phone.canDetect) return 0
    val now = System.currentTimeMillis()
    val from = maxOf(store.long(Store.SINCE), store.long(Store.READ_UNTIL) - OVERLAP_MS, now - FORGET_MS)
    var fresh = 0
    for (entry in phone.log(from)) {
      if (entry.kind != CallRules.Kind.MISSED && entry.kind != CallRules.Kind.REJECTED) continue
      val key = CallRules.key(entry.at, entry.number)
      if (store.find(key) != null) continue
      val rejected = entry.kind == CallRules.Kind.REJECTED
      // Option peut-être activée à l'instant sur le site : on le demande avant d'écarter un appel refusé.
      if (rejected && !store.flag(Store.REJECTED) && now - store.long(Store.SERVER) > FRESH_MS) sync(context, store)
      val sim = store[Store.SIM]?.toIntOrNull()
      // Écartés sur place : rien n'est envoyé à Veanio pour un appel que le professionnel ne veut pas traiter.
      val ignored = when {
        rejected && !store.flag(Store.REJECTED) -> "Appel refusé : pas de réponse (réglage)"
        sim != null && phone.simOf(entry.account) == null -> "Carte SIM non reconnue : choisissez « Toutes les SIM »"
        sim != null && phone.simOf(entry.account) != sim -> "Appel reçu sur l'autre carte SIM"
        else -> null
      }
      val ring = CallRules.ringSeconds(entry.at, store.long(Store.RING_START), store.long(Store.RING_END))
      val added = store.add(key, entry.number, rejected, entry.at, ring, entry.account, phone.isContact(entry), if (ignored == null) State.ASK else State.DONE, ignored.orEmpty())
      if (!added) continue
      fresh++
      store.note(Store.LAST_CALL, "call" to entry.at, "number" to CallRules.mask(entry.number), "rejected" to rejected, "outcome" to (ignored ?: "En cours de traitement"))
    }
    store[Store.READ_UNTIL] = "$now"
    if (fresh > 0) changed()
    return fresh
  }

  /** Fait avancer tout ce qui peut l'être. */
  @Synchronized fun run(context: Context): Result {
    val store = Store.of(context)
    val token = store.token
    val site = store[Store.SITE]
    if (token == null || site == null) return Result(offline = false, nextWake = 0)
    val api = Api(site, token, store[Store.LANG])
    var offline = false
    try {
      val now = System.currentTimeMillis()
      for (row in store.stuck(now - NO_RESULT_MS)) {
        // Ni réussite ni échec signalé par Android : on le dit, et on ne renvoie pas (le SMS est peut-être parti).
        if (store.claim(row.key, State.SENDING, State.DONE, "outcome" to "Envoi non confirmé par le téléphone", "report" to "unknown", "number" to null, "text" to null)) smsNote(store, row, "unknown", null)
      }
      if (store.armed) for (row in store.due(now)) {
        try {
          if (row.state == State.READY) send(context, store, row) else ask(context, store, api, row)
        } catch (e: Unreachable) { offline = true; error(store, e.message) }
      }
      for (row in store.toReport()) {
        try {
          api.post("status", JSONObject().put("recovery_id", row.recovery).put("status", row.report).put("error", row.error ?: JSONObject.NULL))
          // Un autre résultat a pu arriver pendant l'échange (« remis » juste après « envoyé ») : on ne l'efface pas.
          store.writableDatabase.execSQL("UPDATE calls SET report = NULL WHERE key = ? AND report = ?", arrayOf<Any?>(row.key, row.report))
        } catch (e: Unreachable) { offline = true } catch (e: Refused) { store.update(row.key, "report" to null) }
      }
      if (!offline && now - store.long(Store.SERVER) > PING_EVERY_MS) runCatching { ping(context, store, api) }.onFailure { if (it is PhoneUnknown) throw it }
      store.forgetOld()
    } catch (e: PhoneUnknown) {
      unlink(context, store)
    }
    changed()
    return Result(offline, store.nextWake(System.currentTimeMillis()))
  }

  private fun ask(context: Context, store: Store, api: Api, row: CallRow) {
    val now = System.currentTimeMillis()
    if (now - row.at > FORGET_MS) { store.finish(row.key, "Appel trop ancien"); return }
    val answer = try {
      api.post(
        "calls",
        JSONObject().put("number", row.number ?: JSONObject.NULL).put("kind", if (row.rejected) "rejected" else "missed").put("at", row.at).put("now", now)
          .put("ring_seconds", row.ring ?: JSONObject.NULL).put("is_contact", row.contact ?: JSONObject.NULL)
          .put("talked_since", Phone(context).talkedSince(row.number, row.at)),
      )
    } catch (e: Refused) {
      store.finish(row.key, e.message.orEmpty()); error(store, e.message); return
    }
    rules(store, answer)
    val reason = answer.optString("reason_label")
    val recovery = answer.optString("recovery_id")
    when (answer.optString("action")) {
      "send" -> {
        store.update(row.key, "state" to State.READY.name, "recovery" to recovery, "number" to answer.getString("to"), "text" to answer.getString("text"), "until" to 0L, "ready" to now)
        store.find(row.key)?.let { send(context, store, it) }
      }
      "wait" -> {
        store.update(row.key, "state" to State.WAIT.name, "recovery" to recovery, "until" to answer.optLong("until", now + 3_600_000L), "outcome" to reason)
        callNote(store, row, reason)
      }
      else -> {
        store.finish(row.key, reason)
        callNote(store, row, reason)
      }
    }
  }

  private fun send(context: Context, store: Store, row: CallRow) {
    val phone = Phone(context)
    val to = row.number
    val text = row.text
    if (to == null || text == null) { store.finish(row.key, "Message perdu", "report" to "failed", "error" to "Message perdu"); return }
    if (phone.talkedSince(to, row.at)) {
      store.finish(row.key, "Rappelé entre-temps : SMS annulé", "report" to "cancelled"); callNote(store, row, "Rappelé entre-temps : SMS annulé"); return
    }
    if (System.currentTimeMillis() - row.ready > SEND_WITHIN_MS) {
      fail(context, store, row, row.error ?: "Trop de temps écoulé depuis l'appel"); return
    }
    if (phone.mode != "auto") {
      // Pas d'autorisation d'envoyer : le message est prêt, le professionnel l'envoie lui-même.
      if (!store.claim(row.key, State.READY, State.DONE, "outcome" to "SMS préparé : à vous de l'envoyer", "report" to "prepared", "number" to null, "text" to null)) return
      Notifier.prepared(context, row.key, to, text)
      smsNote(store, row, "prepared", null)
      callNote(store, row, "SMS préparé : à vous de l'envoyer")
      return
    }
    val parts = SmsSender.split(context, text, phone.simOf(row.account))
    // À partir d'ici, cet appel ne pourra plus jamais déclencher un autre SMS (sauf échec certain, voir smsResult).
    if (!store.claim(row.key, State.READY, State.SENDING, "tries" to row.tries + 1, "parts" to parts.size, "ok" to 0, "ko" to 0, "delivered" to 0, "error" to null)) return
    try {
      SmsSender.send(context, row.key, to, parts, phone.simOf(row.account))
    } catch (e: Exception) {
      Log.w(TAG, "envoi refusé par Android : ${e.javaClass.simpleName}")
      store.claim(row.key, State.SENDING, State.READY)
      store.find(row.key)?.let { fail(context, store, it, if (e is SecurityException) "Autorisation d'envoyer des SMS retirée" else "Envoi refusé par le téléphone") }
    }
  }

  private val results = Any()

  /** Android vient de dire ce qui est arrivé à un morceau de SMS. Verrou à part : ce compte rendu n'attend jamais le réseau internet. */
  fun smsResult(context: Context, key: String, kind: String, ok: Boolean, code: Int) {
    synchronized(results) { settle(context, Store.of(context), key, kind, ok, code) }
    changed()
  }

  private fun settle(context: Context, store: Store, key: String, kind: String, ok: Boolean, code: Int) {
    if (kind == SmsSender.DELIVERED) {
      if (!ok) return
      store.count(key, "delivered")
      val row = store.find(key) ?: return
      if (row.parts > 0 && row.delivered >= row.parts) { store.update(key, "report" to "delivered", "outcome" to "SMS remis"); smsNote(store, row, "delivered", null) }
      return
    }
    store.count(key, if (ok) "ok" else "ko", if (ok) null else CallRules.smsError(code))
    val row = store.find(key) ?: return
    if (row.state != State.SENDING) {
      // Résultat arrivé après dix minutes d'attente : on corrige « non confirmé ».
      if (ok && row.state == State.DONE && row.ok >= row.parts) { store.update(key, "report" to "sent", "outcome" to "SMS envoyé"); smsNote(store, row, "sent", null) }
      return
    }
    when (CallRules.smsOutcome(row.parts, row.ok, row.ko, code, row.tries)) {
      CallRules.SmsOutcome.WAITING -> Unit
      CallRules.SmsOutcome.SENT -> {
        store.finish(key, "SMS envoyé", "report" to "sent", "error" to null); smsNote(store, row, "sent", null); callNote(store, row, "SMS envoyé")
      }
      CallRules.SmsOutcome.RETRY -> {
        store.claim(key, State.SENDING, State.READY, "until" to System.currentTimeMillis() + CallRules.retryDelay(row.tries), "outcome" to "Pas de réseau mobile : nouvel essai prévu")
        smsNote(store, row, "retry", row.error); callNote(store, row, "Pas de réseau mobile : nouvel essai prévu")
      }
      CallRules.SmsOutcome.FAILED -> fail(context, store, row, row.error ?: CallRules.smsError(code))
    }
  }

  private fun fail(context: Context, store: Store, row: CallRow, why: String) {
    store.finish(row.key, "SMS non parti : $why", "report" to "failed", "error" to why)
    smsNote(store, row, "failed", why)
    callNote(store, row, "SMS non parti")
    error(store, why)
    Notifier.failed(context, row.key, row.number, why)
  }

  /** Réglages du moment, si internet est là ; sinon, ceux de la dernière fois. */
  private fun sync(context: Context, store: Store) {
    val token = store.token ?: return
    val site = store[Store.SITE] ?: return
    runCatching { ping(context, store, Api(site, token, store[Store.LANG])) }
  }

  /** Donne des nouvelles à Veanio et reprend les réglages changés sur le site. */
  fun ping(context: Context, store: Store, api: Api) {
    val phone = Phone(context)
    val health = JSONObject().put("call_log", phone.canDetect).put("sms", phone.mode == "auto").put("battery", phone.batteryFree)
      .put("background", !phone.backgroundRestricted).put("notifications", phone.notifications).put("sims", phone.sims().size)
    rules(store, api.post("ping", JSONObject().put("send_mode", phone.mode).put("health", health).put("android_sdk", android.os.Build.VERSION.SDK_INT)))
  }

  private fun rules(store: Store, answer: JSONObject) {
    val s = answer.optJSONObject("settings") ?: return
    store[Store.SERVER] = "${System.currentTimeMillis()}"
    store.flag(Store.REJECTED, s.optBoolean("rejected_calls"))
    s.optString("language").takeIf { it.isNotEmpty() }?.let { store[Store.LANG] = it }
    val on = s.optBoolean("enabled")
    // Réactivée depuis le site : les appels reçus pendant la pause ne déclenchent rien.
    if (on && !store.flag(Store.ON)) store[Store.SINCE] = "${System.currentTimeMillis()}"
    store.flag(Store.ON, on)
  }

  private fun unlink(context: Context, store: Store) {
    store.flag(Store.ON, false)
    store.token = null
    error(store, "Ce téléphone n'est plus relié à Veanio : réactivez la réponse automatique")
    Notifier.unlinked(context)
  }

  private fun callNote(store: Store, row: CallRow, outcome: String) = store.note(Store.LAST_CALL, "call" to row.at, "number" to row.shown, "rejected" to row.rejected, "outcome" to outcome)
  private fun smsNote(store: Store, row: CallRow, status: String, error: String?) = store.note(Store.LAST_SMS, "number" to row.shown, "status" to status, "error" to error)
  private fun error(store: Store, text: String?) = store.note(Store.LAST_ERROR, "text" to (text ?: "Erreur inconnue"))
}
