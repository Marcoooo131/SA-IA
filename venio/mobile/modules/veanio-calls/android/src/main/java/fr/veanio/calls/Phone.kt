package fr.veanio.calls

import android.Manifest
import android.annotation.SuppressLint
import android.app.ActivityManager
import android.content.Context
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.CallLog
import android.provider.ContactsContract
import android.telecom.TelecomManager
import android.telephony.SubscriptionManager
import android.telephony.TelephonyManager
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat

internal data class LogEntry(val number: String?, val kind: CallRules.Kind, val at: Long, val duration: Long, val account: String?, val saved: Boolean)

/** Lecture du téléphone : autorisations, journal d'appels, répertoire, cartes SIM. N'écrit jamais rien. */
@SuppressLint("MissingPermission")
internal class Phone(private val context: Context) {

  fun can(permission: String) = ContextCompat.checkSelfPermission(context, permission) == PackageManager.PERMISSION_GRANTED

  /** Version « Play Store » : les autorisations sensibles sont retirées à la construction, la fonction ne peut pas exister. */
  val supported: Boolean by lazy {
    val asked = context.packageManager.getPackageInfo(context.packageName, PackageManager.GET_PERMISSIONS).requestedPermissions.orEmpty()
    Manifest.permission.READ_CALL_LOG in asked && Manifest.permission.SEND_SMS in asked
  }
  val hasTelephony: Boolean get() = context.packageManager.hasSystemFeature(PackageManager.FEATURE_TELEPHONY)
  val canDetect: Boolean get() = can(Manifest.permission.READ_CALL_LOG) && can(Manifest.permission.READ_PHONE_STATE)
  val simReady: Boolean get() = context.getSystemService(TelephonyManager::class.java)?.let { it.simState == TelephonyManager.SIM_STATE_READY || sims().isNotEmpty() } ?: false

  /** auto : le SMS part tout seul. manual : il est préparé, le professionnel l'envoie. off : aucun appel n'est vu. */
  val mode: String get() = when {
    !supported || !hasTelephony || !canDetect -> "off"
    can(Manifest.permission.SEND_SMS) -> "auto"
    else -> "manual"
  }

  // ------------------------------------------------------------------ journal d'appels

  fun log(since: Long): List<LogEntry> {
    if (!can(Manifest.permission.READ_CALL_LOG)) return emptyList()
    val columns = arrayOf(
      CallLog.Calls.NUMBER, CallLog.Calls.NUMBER_PRESENTATION, CallLog.Calls.TYPE, CallLog.Calls.DATE, CallLog.Calls.DURATION,
      CallLog.Calls.PHONE_ACCOUNT_ID, CallLog.Calls.CACHED_NAME, CallLog.Calls.CACHED_LOOKUP_URI,
    )
    val cursor = context.contentResolver.query(CallLog.Calls.CONTENT_URI, columns, "${CallLog.Calls.DATE} >= ?", arrayOf("$since"), "${CallLog.Calls.DATE} ASC")
    return cursor?.use { c ->
      buildList {
        while (c.moveToNext()) {
          val lookup = c.getString(7).orEmpty()
          add(
            LogEntry(
              number = CallRules.number(c.getString(0), if (c.isNull(1)) CallRules.PRESENTATION_ALLOWED else c.getInt(1)),
              kind = CallRules.kind(c.getInt(2), c.getLong(4)), at = c.getLong(3), duration = c.getLong(4), account = c.getString(5),
              // Nom posé par l'application Téléphone, et bien issu du répertoire (pas d'un annuaire en ligne).
              saved = !c.getString(6).isNullOrBlank() && "/contacts/lookup/" in lookup && "encoded" !in lookup,
            ),
          )
        }
      }
    }.orEmpty()
  }

  /** Le professionnel a-t-il eu cette personne au téléphone depuis ? Alors le SMS n'a plus lieu d'être. */
  fun talkedSince(number: String?, at: Long): Boolean = number != null && log(at + 1).any {
    it.duration > 0 && (it.kind == CallRules.Kind.ANSWERED || it.kind == CallRules.Kind.OUTGOING) && CallRules.samePerson(it.number, number)
  }

  /** Vrai ou faux si le répertoire est lisible ; sinon ce que l'application Téléphone en a noté, ou null si on ne sait pas. */
  fun isContact(entry: LogEntry): Boolean? {
    if (entry.saved) return true
    if (entry.number == null || !can(Manifest.permission.READ_CONTACTS)) return null
    return runCatching {
      val uri = Uri.withAppendedPath(ContactsContract.PhoneLookup.CONTENT_FILTER_URI, Uri.encode(entry.number))
      context.contentResolver.query(uri, arrayOf(ContactsContract.PhoneLookup._ID), null, null, null)?.use { it.count > 0 }
    }.getOrNull()
  }

  // ------------------------------------------------------------------ cartes SIM

  data class Sim(val id: Int, val slot: Int, val label: String)

  fun sims(): List<Sim> {
    if (!can(Manifest.permission.READ_PHONE_STATE)) return emptyList()
    return runCatching {
      context.getSystemService(SubscriptionManager::class.java)?.activeSubscriptionInfoList.orEmpty()
        .map { Sim(it.subscriptionId, it.simSlotIndex, it.displayName?.toString()?.ifBlank { null } ?: "SIM ${it.simSlotIndex + 1}") }
    }.getOrDefault(emptyList())
  }

  /** Carte SIM qui a reçu l'appel : la réponse part de la même. Null si le téléphone ne la nomme pas clairement. */
  fun simOf(account: String?): Int? {
    val sims = sims()
    if (sims.size == 1) return sims[0].id
    if (account.isNullOrBlank()) return null
    if (Build.VERSION.SDK_INT >= 30) {
      runCatching {
        val handle = context.getSystemService(TelecomManager::class.java)?.callCapablePhoneAccounts?.firstOrNull { it.id == account }
        val id = handle?.let { context.getSystemService(TelephonyManager::class.java)?.getSubscriptionId(it) }
        if (id != null && sims.any { it.id == id }) return id
      }
    }
    return account.toIntOrNull()?.takeIf { id -> sims.any { it.id == id } }
  }

  // ------------------------------------------------------------------ ce qui peut arrêter le travail en arrière-plan

  val batteryFree: Boolean get() = context.getSystemService(PowerManager::class.java)?.isIgnoringBatteryOptimizations(context.packageName) ?: true
  val backgroundRestricted: Boolean get() = Build.VERSION.SDK_INT >= 28 && context.getSystemService(ActivityManager::class.java)?.isBackgroundRestricted == true
  val notifications: Boolean get() = NotificationManagerCompat.from(context).areNotificationsEnabled()

  /** Android retire les autorisations d'une application qu'on n'ouvre plus pendant des mois, sauf si le professionnel l'en empêche. */
  val keepsPermissions: Boolean get() = Build.VERSION.SDK_INT < 30 || context.packageManager.isAutoRevokeWhitelisted
}
