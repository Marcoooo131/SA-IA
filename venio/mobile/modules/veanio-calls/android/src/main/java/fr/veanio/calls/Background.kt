package fr.veanio.calls

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.provider.CallLog
import android.telephony.TelephonyManager
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequest
import androidx.work.OutOfQuotaPolicy
import androidx.work.PeriodicWorkRequest
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import androidx.work.Data
import java.util.concurrent.TimeUnit

/**
 * Trois façons d'apprendre un appel, pour qu'aucune panne d'une seule ne le fasse perdre :
 * 1. l'état du téléphone (immédiat, même application fermée) ;
 * 2. tout changement du journal d'appels (deuxième appel pendant une conversation, téléphone qui note l'appel en retard) ;
 * 3. un contrôle toutes les quinze minutes.
 * Dans les trois cas, c'est le journal d'appels qui dit s'il s'agit d'un appel manqué.
 */
internal object Schedule {
  private const val NOW = "veanio-appels"
  private const val JOURNAL = "veanio-appels-journal"
  private const val NETWORK = "veanio-appels-reseau"
  private const val LATER = "veanio-appels-plus-tard"
  private const val WATCH = "veanio-appels-controle"

  private fun request(kind: String) = OneTimeWorkRequest.Builder(CallWorker::class.java).setInputData(Data.Builder().putString(CallWorker.KIND, kind).build())

  /** Tout de suite. ``call`` : un appel vient de finir, sa ligne peut mettre quelques secondes à apparaître dans le journal. */
  fun now(context: Context, call: Boolean = false) {
    val r = request(if (call) CallWorker.CALL else CallWorker.CHECK)
    // Avant Android 12, un travail « prioritaire » afficherait une notification : le travail ordinaire part aussitôt et suffit.
    if (Build.VERSION.SDK_INT >= 31) r.setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST)
    WorkManager.getInstance(context).enqueueUniqueWork(NOW, ExistingWorkPolicy.APPEND_OR_REPLACE, r.build())
  }

  fun whenOnline(context: Context) {
    val r = request(CallWorker.ONLINE).setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
      .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS).build()
    WorkManager.getInstance(context).enqueueUniqueWork(NETWORK, ExistingWorkPolicy.KEEP, r)
  }

  fun at(context: Context, time: Long) {
    val r = request(CallWorker.CHECK).setInitialDelay((time - System.currentTimeMillis()).coerceAtLeast(0L) + 500L, TimeUnit.MILLISECONDS).build()
    WorkManager.getInstance(context).enqueueUniqueWork(LATER, ExistingWorkPolicy.REPLACE, r)
  }

  fun journal(context: Context) {
    val r = request(CallWorker.JOURNAL).setConstraints(
      Constraints.Builder().addContentUriTrigger(CallLog.Calls.CONTENT_URI, true)
        .setTriggerContentUpdateDelay(2, TimeUnit.SECONDS).setTriggerContentMaxDelay(15, TimeUnit.SECONDS).build(),
    ).build()
    WorkManager.getInstance(context).enqueueUniqueWork(JOURNAL, ExistingWorkPolicy.APPEND_OR_REPLACE, r)
  }

  /** Mise en route : à l'activation, au démarrage du téléphone, après une mise à jour. Peut être appelée sans risque à tout moment. */
  fun arm(context: Context) {
    WorkManager.getInstance(context).cancelUniqueWork(JOURNAL)
    journal(context)
    WorkManager.getInstance(context).enqueueUniquePeriodicWork(WATCH, ExistingPeriodicWorkPolicy.UPDATE, PeriodicWorkRequest.Builder(CallWorker::class.java, 15, TimeUnit.MINUTES).build())
    now(context)
  }

  fun disarm(context: Context) = WorkManager.getInstance(context).let { w -> listOf(JOURNAL, NETWORK, LATER, WATCH).forEach { w.cancelUniqueWork(it) } }
}

class CallWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
  override fun doWork(): Result {
    val kind = inputData.getString(KIND) ?: CHECK
    val c = applicationContext
    val store = Store.of(c)
    if (store[Store.TOKEN] == null) return Result.success()
    // L'appel vient de finir : on laisse au téléphone jusqu'à dix secondes pour l'écrire dans son journal.
    var fresh = Engine.scan(c)
    if (kind == CALL) for (i in 1..10) { if (fresh > 0 || isStopped) break; Thread.sleep(1_000); fresh = Engine.scan(c) }
    val r = Engine.run(c)
    if (kind == JOURNAL) Schedule.journal(c)      // un déclencheur de contenu ne sert qu'une fois
    if (r.nextWake > 0) Schedule.at(c, r.nextWake)
    if (r.offline) { if (kind == ONLINE) return Result.retry(); Schedule.whenOnline(c) }
    return Result.success()
  }

  companion object {
    const val KIND = "raison"
    const val CALL = "appel"
    const val CHECK = "controle"
    const val JOURNAL = "journal"
    const val ONLINE = "reseau"
  }
}

/** Le téléphone sonne, décroche ou raccroche. Sert de réveil et mesure la sonnerie ; ne décide jamais qu'un appel est manqué. */
class PhoneStateReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != TelephonyManager.ACTION_PHONE_STATE_CHANGED) return
    val store = Store.of(context)
    if (!store.armed) return
    val now = System.currentTimeMillis()
    when (intent.getStringExtra(TelephonyManager.EXTRA_STATE)) {
      TelephonyManager.EXTRA_STATE_RINGING -> if (store.long(Store.RING_START) <= store.long(Store.RING_END)) store[Store.RING_START] = "$now"
      TelephonyManager.EXTRA_STATE_OFFHOOK -> store[Store.RING_START] = null
      TelephonyManager.EXTRA_STATE_IDLE -> {
        // Android envoie ce message deux fois ; la première fin de sonnerie est la bonne.
        if (store.long(Store.RING_START) > store.long(Store.RING_END)) store[Store.RING_END] = "$now"
        Schedule.now(context, call = true)
      }
    }
  }
}

/** Téléphone redémarré ou application mise à jour : la surveillance reprend, et les appels manqués entre-temps sont lus. */
class RestartReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != Intent.ACTION_BOOT_COMPLETED && intent.action != Intent.ACTION_MY_PACKAGE_REPLACED) return
    if (Store.of(context)[Store.TOKEN] != null) Schedule.arm(context)
  }
}
