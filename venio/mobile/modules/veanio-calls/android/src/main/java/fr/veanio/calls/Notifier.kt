package fr.veanio.calls

import android.annotation.SuppressLint
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat

/** Ce que le professionnel doit faire lui-même : envoyer un message préparé, rappeler, réactiver. Jamais de notification pour un SMS parti. */
internal object Notifier {
  private const val CHANNEL = "appels-manques"

  /** L'application Messages s'ouvre avec le texte déjà écrit ; rien ne part sans un appui sur « Envoyer ». */
  fun composer(to: String, text: String): Intent = Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:$to")).putExtra("sms_body", text).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

  fun prepared(context: Context, key: String, to: String, text: String) =
    show(context, key, say(context, "Appel manqué : réponse prête"), say(context, "Touchez pour envoyer le SMS au {0}.", CallRules.local(to)), composer(to, text))

  fun failed(context: Context, key: String, to: String?, why: String) =
    show(context, key, say(context, "SMS non parti"), "${say(context, why)}. ${say(context, "Pensez à rappeler {0}.", to?.let(CallRules::local) ?: say(context, "votre client"))}", to?.let { Intent(Intent.ACTION_DIAL, Uri.parse("tel:$it")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) } ?: home(context))

  fun unlinked(context: Context) = show(context, "relier", say(context, "Réponse automatique arrêtée"), say(context, "Ce téléphone n'est plus relié à Veanio. Ouvrez l'application pour la réactiver."), home(context))

  private fun say(context: Context, text: String, value: String = ""): String = Words.say(Store.of(context)[Store.LANG], text, value)

  private fun home(context: Context): Intent = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: Intent()

  @SuppressLint("MissingPermission")
  private fun show(context: Context, key: String, title: String, text: String, target: Intent) {
    val manager = NotificationManagerCompat.from(context)
    if (!manager.areNotificationsEnabled()) return
    if (Build.VERSION.SDK_INT >= 26) {
      context.getSystemService(NotificationManager::class.java)?.createNotificationChannel(
        NotificationChannel(CHANNEL, say(context, "Appels manqués"), NotificationManager.IMPORTANCE_HIGH).apply { description = say(context, "Réponses à envoyer et SMS non partis") })
    }
    val icon = context.resources.getIdentifier("notification_icon", "drawable", context.packageName).takeIf { it != 0 } ?: android.R.drawable.sym_action_chat
    val tap = PendingIntent.getActivity(context, key.hashCode(), target, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    manager.notify(
      key.hashCode(),
      NotificationCompat.Builder(context, CHANNEL).setSmallIcon(icon).setColor(0xFFF28C28.toInt()).setContentTitle(title).setContentText(text)
        .setStyle(NotificationCompat.BigTextStyle().bigText(text)).setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
        .setPriority(NotificationCompat.PRIORITY_HIGH).setAutoCancel(true).setContentIntent(tap).build(),
    )
  }
}
