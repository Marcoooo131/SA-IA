package fr.veanio.calls

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.telephony.SmsManager
import android.telephony.SmsMessage
import android.telephony.SubscriptionManager
import java.util.concurrent.ConcurrentHashMap

/** Envoi par le réseau mobile du professionnel, avec son forfait. Android rend compte de chaque morceau. */
internal object SmsSender {
  const val SENT = "envoi"
  const val DELIVERED = "remise"

  private fun manager(context: Context, sim: Int?): SmsManager {
    val id = sim ?: SubscriptionManager.getDefaultSmsSubscriptionId().takeIf { it != SubscriptionManager.INVALID_SUBSCRIPTION_ID }
    @Suppress("DEPRECATION")
    return if (Build.VERSION.SDK_INT >= 31) context.getSystemService(SmsManager::class.java).let { if (id == null) it else it.createForSubscriptionId(id) }
    else if (id == null) SmsManager.getDefault() else SmsManager.getSmsManagerForSubscriptionId(id)
  }

  fun split(context: Context, text: String, sim: Int?): ArrayList<String> = manager(context, sim).divideMessage(text)

  fun send(context: Context, key: String, to: String, parts: ArrayList<String>, sim: Int?) {
    val sent = ArrayList(parts.indices.map { pending(context, key, it, SENT, PendingIntent.FLAG_IMMUTABLE) })
    // Modifiable : Android y joint l'accusé de réception de l'opérateur. Destinataire fixé, donc sans risque.
    val delivered = ArrayList(parts.indices.map { pending(context, key, it, DELIVERED, if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0) })
    if (parts.size == 1) manager(context, sim).sendTextMessage(to, null, parts[0], sent[0], delivered[0])
    else manager(context, sim).sendMultipartTextMessage(to, null, parts, sent, delivered)
  }

  private fun pending(context: Context, key: String, part: Int, kind: String, flag: Int): PendingIntent {
    val intent = Intent(context, SmsResultReceiver::class.java).setAction(kind).setData(Uri.parse("veanio-sms://$key/$part"))
    return PendingIntent.getBroadcast(context, 0, intent, flag or PendingIntent.FLAG_UPDATE_CURRENT)
  }

  // ------------------------------------------------------------------ bouton « Tester le SMS »

  private class Test(val parts: Int, val done: (String, String?) -> Unit) { var ok = 0; var ko = 0; var error: String? = null }
  private val tests = ConcurrentHashMap<String, Test>()
  const val TEST = "essai-"

  /** Un vrai SMS, demandé par le professionnel, vers le numéro qu'il a saisi. Il n'entre pas dans l'historique des appels. */
  fun test(context: Context, to: String, text: String, sim: Int?, done: (String, String?) -> Unit): String {
    val key = "$TEST${System.nanoTime()}"
    val parts = split(context, text, sim)
    tests[key] = Test(parts.size, done)
    try { send(context, key, to, parts, sim) } catch (e: Exception) { tests.remove(key); throw e }
    return key
  }

  fun testResult(key: String, ok: Boolean, code: Int) {
    val t = tests[key] ?: return
    synchronized(t) {
      if (ok) t.ok++ else { t.ko++; t.error = CallRules.smsError(code) }
      if (t.ok + t.ko == t.parts) { tests.remove(key); t.done(if (t.ko == 0) "sent" else "failed", t.error) }
    }
  }

  fun testTimeout(key: String) { tests.remove(key)?.done?.invoke("unknown", null) }
}

class SmsResultReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val key = intent.data?.host ?: return
    val kind = intent.action ?: return
    val code = resultCode
    var ok = code == android.app.Activity.RESULT_OK
    if (kind == SmsSender.DELIVERED && ok) ok = received(intent) ?: return
    if (key.startsWith(SmsSender.TEST)) { if (kind == SmsSender.SENT) SmsSender.testResult(key, ok, code); return }
    val wait = goAsync()
    Thread {
      try { Engine.smsResult(context, key, kind, ok, code); Schedule.now(context) } finally { wait.finish() }
    }.start()
  }

  /** Accusé de réception : vrai si remis, faux si refusé, null s'il est provisoire ou illisible. */
  private fun received(intent: Intent): Boolean? {
    val pdu = intent.getByteArrayExtra("pdu") ?: return null
    val status = runCatching { SmsMessage.createFromPdu(pdu, intent.getStringExtra("format"))?.status }.getOrNull() ?: return null
    return if (status == 0) true else if (status in 0x40..0x7F) false else null
  }
}
