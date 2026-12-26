package fr.veanio.calls

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONObject

/** Pont avec l'écran « Réponse automatique aux appels manqués ». Toute la logique est dans Engine : elle tourne sans cet écran. */
class VeanioCallsModule : Module() {
  private val context: Context get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("VeanioCalls")
    Events("onChange")

    OnStartObserving { Engine.listener = { runCatching { sendEvent("onChange", emptyMap<String, Any?>()) } } }
    OnStopObserving { Engine.listener = null }

    AsyncFunction("getState") { state() }

    /** Ce téléphone répond désormais aux appels manqués, à partir de maintenant : aucun appel passé n'est repris. */
    AsyncFunction("connect") { site: String, token: String, rejectedCalls: Boolean ->
      require(site.startsWith("https://") || site.startsWith("http://10.0.2.2") || site.startsWith("http://localhost")) { "Adresse non sécurisée" }
      val store = Store.of(context)
      store.clear()
      store.token = token
      store[Store.SITE] = site
      store[Store.SINCE] = "${System.currentTimeMillis()}"
      store.flag(Store.REJECTED, rejectedCalls)
      store.flag(Store.ON, true)
      Schedule.arm(context)
      state()
    }

    /** Réglages enregistrés dans l'application : appliqués sans attendre la prochaine conversation avec Veanio. */
    AsyncFunction("configure") { enabled: Boolean, rejectedCalls: Boolean ->
      val store = Store.of(context)
      if (enabled && !store.flag(Store.ON)) store[Store.SINCE] = "${System.currentTimeMillis()}"
      store.flag(Store.ON, enabled)
      store.flag(Store.REJECTED, rejectedCalls)
      store[Store.SERVER] = null       // force un échange complet au prochain passage
      if (store[Store.TOKEN] != null) Schedule.arm(context)
      state()
    }

    AsyncFunction("setSim") { sim: Int? ->
      Store.of(context)[Store.SIM] = sim?.toString()
      state()
    }

    /** Déconnexion du compte : le jeton est détruit des deux côtés et tout ce que le module gardait est effacé. */
    AsyncFunction("disconnect") {
      val store = Store.of(context)
      val token = store.token
      val site = store[Store.SITE]
      Schedule.disarm(context)
      store.clear()
      if (token != null && site != null) runCatching { Api(site, token).post("disconnect") }
      state()
    }

    /** Relit le journal, relance ce qui attend et remet la surveillance en route (après un arrêt forcé, par exemple). */
    AsyncFunction("checkNow") {
      Store.of(context)[Store.SERVER] = null
      Schedule.arm(context)
      state()
    }

    /** Vrai SMS d'essai, vers le numéro saisi par le professionnel. Répond quand le réseau mobile a répondu. */
    AsyncFunction("sendTest") { number: String, text: String, promise: Promise ->
      val phone = Phone(context)
      if (phone.mode != "auto" && !phone.can(Manifest.permission.SEND_SMS)) {
        promise.resolve(mapOf("status" to "failed", "error" to "Autorisation d'envoyer des SMS manquante"))
        return@AsyncFunction
      }
      val main = Handler(Looper.getMainLooper())
      try {
        val sim = Store.of(context)[Store.SIM]?.toIntOrNull()
        val key = SmsSender.test(context, number, text, sim) { status, error -> promise.resolve(mapOf("status" to status, "error" to error)) }
        main.postDelayed({ SmsSender.testTimeout(key) }, 60_000)
      } catch (e: Exception) {
        promise.resolve(mapOf("status" to "failed", "error" to "Envoi refusé par le téléphone"))
      }
    }

    /** Ouvre l'application Messages avec le texte déjà écrit. Rien ne part sans l'accord du professionnel. */
    AsyncFunction("compose") { number: String, text: String ->
      runCatching { context.startActivity(Notifier.composer(number, text)) }.isSuccess
    }

    AsyncFunction("openSettings") { screen: String -> showSettings(screen) }
  }

  private fun state(): Map<String, Any?> {
    val store = Store.of(context)
    val phone = Phone(context)
    fun note(k: String): Map<String, Any?>? = store[k]?.let { text ->
      runCatching { JSONObject(text).let { o -> o.keys().asSequence().associateWith { n -> o.get(n).let { v -> if (v == JSONObject.NULL) null else if (v is Number) v.toDouble() else v } } } }.getOrNull()
    }
    return mapOf(
      "installId" to store.installId,
      "label" to listOf(Build.MANUFACTURER.replaceFirstChar { it.uppercase() }, Build.MODEL).joinToString(" ").take(80),
      "sdk" to Build.VERSION.SDK_INT,
      "supported" to (phone.supported && phone.hasTelephony),
      "connected" to (store[Store.TOKEN] != null),
      "enabled" to store.armed,
      "mode" to phone.mode,
      "permissions" to mapOf(
        "callLog" to phone.can(Manifest.permission.READ_CALL_LOG), "phoneState" to phone.can(Manifest.permission.READ_PHONE_STATE),
        "sms" to phone.can(Manifest.permission.SEND_SMS), "contacts" to phone.can(Manifest.permission.READ_CONTACTS), "notifications" to phone.notifications,
      ),
      "smsRestricted" to smsRestricted(phone),
      "batteryFree" to phone.batteryFree,
      "backgroundRestricted" to phone.backgroundRestricted,
      "keepsPermissions" to phone.keepsPermissions,
      "simReady" to phone.simReady,
      "sims" to phone.sims().map { mapOf("id" to it.id, "slot" to it.slot, "label" to it.label) },
      "sim" to store[Store.SIM]?.toIntOrNull(),
      "waiting" to store.waiting(),
      "checkedAt" to store.long(Store.CHECKED).takeIf { it > 0 }?.toDouble(),
      "serverAt" to store.long(Store.SERVER).takeIf { it > 0 }?.toDouble(),
      "lastCall" to note(Store.LAST_CALL),
      "lastSms" to note(Store.LAST_SMS),
      "lastError" to note(Store.LAST_ERROR),
    )
  }

  /**
   * Depuis Android 15, une application installée hors d'un magasin ne peut recevoir l'autorisation SMS qu'après « Autoriser les
   * paramètres restreints ». Le nom de ce contrôle n'est pas public : en cas de doute, l'écran affiche simplement la marche à suivre.
   */
  private fun smsRestricted(phone: Phone): Boolean {
    if (Build.VERSION.SDK_INT < 35 || phone.can(Manifest.permission.SEND_SMS)) return false
    val installer = runCatching { context.packageManager.getInstallSourceInfo(context.packageName).installingPackageName }.getOrNull()
    return installer !in STORES
  }

  @SuppressLint("BatteryLife")   // la fonction n'a de sens que si Android ne l'endort pas ; voir la note Google Play dans docs/appels-manques-android.md
  private fun showSettings(screen: String): Boolean {
    val app = Uri.parse("package:${context.packageName}")
    val wanted = when (screen) {
      "battery" -> Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, app)
      "notifications" -> if (Build.VERSION.SDK_INT >= 26) Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName) else null
      else -> null
    } ?: Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, app)
    val fallback = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, app)
    return listOf(wanted, fallback).any { i -> runCatching { context.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }.isSuccess }
  }

  private companion object {
    val STORES = setOf("com.android.vending", "com.sec.android.app.samsungapps", "com.huawei.appmarket")
  }
}
