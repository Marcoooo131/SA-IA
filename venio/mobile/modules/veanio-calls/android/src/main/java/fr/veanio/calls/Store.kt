package fr.veanio.calls

import android.content.ContentValues
import android.content.Context
import android.database.Cursor
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import org.json.JSONObject
import java.io.File
import java.security.KeyStore
import java.util.UUID
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** Où en est la réponse à un appel. */
internal enum class State {
  ASK,        // à signaler à Veanio
  WAIT,       // hors horaires : redemander à la réouverture
  READY,      // texte reçu, à envoyer
  SENDING,    // confié au réseau mobile, résultat attendu : ne sera jamais renvoyé
  DONE,
}

internal data class CallRow(
  val key: String, val number: String?, val shown: String, val rejected: Boolean, val at: Long, val ring: Double?, val account: String?,
  val contact: Boolean?, val state: State, val until: Long, val recovery: String?, val text: String?, val tries: Int,
  val parts: Int, val ok: Int, val ko: Int, val delivered: Int, val report: String?, val error: String?, val outcome: String, val ready: Long, val updated: Long,
)

/**
 * Mémoire du module : réglages et appels en cours. Rangée hors des sauvegardes Google (noBackupFilesDir) ; le numéro et le
 * texte d'un appel sont effacés dès qu'il est traité, il ne reste qu'un numéro partiel pour le diagnostic.
 */
internal class Store private constructor(context: Context) :
  SQLiteOpenHelper(context, File(context.noBackupFilesDir, "veanio_appels.db").path, null, 1) {

  override fun onCreate(db: SQLiteDatabase) {
    db.execSQL("CREATE TABLE kv (k TEXT PRIMARY KEY, v TEXT)")
    db.execSQL(
      "CREATE TABLE calls (key TEXT PRIMARY KEY, number TEXT, shown TEXT NOT NULL, rejected INTEGER NOT NULL, at INTEGER NOT NULL, ring REAL, account TEXT," +
        " contact INTEGER, state TEXT NOT NULL, until INTEGER NOT NULL DEFAULT 0, recovery TEXT, text TEXT, tries INTEGER NOT NULL DEFAULT 0," +
        " parts INTEGER NOT NULL DEFAULT 0, ok INTEGER NOT NULL DEFAULT 0, ko INTEGER NOT NULL DEFAULT 0, delivered INTEGER NOT NULL DEFAULT 0," +
        " report TEXT, error TEXT, outcome TEXT NOT NULL DEFAULT '', ready INTEGER NOT NULL DEFAULT 0, updated INTEGER NOT NULL)",
    )
  }

  override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) = Unit

  // ------------------------------------------------------------------ réglages

  operator fun get(k: String): String? =
    readableDatabase.rawQuery("SELECT v FROM kv WHERE k = ?", arrayOf(k)).use { if (it.moveToFirst()) it.getString(0) else null }

  operator fun set(k: String, v: String?) {
    if (v == null) writableDatabase.delete("kv", "k = ?", arrayOf(k))
    else writableDatabase.insertWithOnConflict("kv", null, ContentValues().apply { put("k", k); put("v", v) }, SQLiteDatabase.CONFLICT_REPLACE)
  }

  fun long(k: String): Long = get(k)?.toLongOrNull() ?: 0L
  fun flag(k: String): Boolean = get(k) == "1"
  fun flag(k: String, on: Boolean) = set(k, if (on) "1" else "0")

  /** Identifiant aléatoire de cette installation : ni numéro de série, ni identifiant publicitaire. */
  val installId: String
    @Synchronized get() = get(INSTALL) ?: UUID.randomUUID().toString().also { set(INSTALL, it) }

  /** Jeton de la ligne, chiffré par une clé qui ne quitte pas la puce de sécurité du téléphone. */
  var token: String?
    get() = get(TOKEN)?.let { runCatching { Vault.open(it) }.getOrNull() }
    set(value) = set(TOKEN, value?.let(Vault::seal))

  /** La fonction est active sur ce téléphone et reliée à un compte. */
  val armed: Boolean get() = flag(ON) && get(TOKEN) != null

  // ------------------------------------------------------------------ appels

  /** Rend vrai si l'appel est nouveau. Un appel déjà connu n'est jamais ajouté une seconde fois. */
  fun add(key: String, number: String?, rejected: Boolean, at: Long, ring: Double?, account: String?, contact: Boolean?, state: State, outcome: String = ""): Boolean {
    val v = ContentValues().apply {
      put("key", key); put("number", if (state == State.DONE) null else number); put("shown", CallRules.mask(number)); put("rejected", if (rejected) 1 else 0); put("at", at)
      put("ring", ring); put("account", account); put("contact", contact?.let { if (it) 1 else 0 }); put("state", state.name); put("outcome", outcome); put("updated", System.currentTimeMillis())
    }
    return writableDatabase.insertWithOnConflict("calls", null, v, SQLiteDatabase.CONFLICT_IGNORE) != -1L
  }

  fun find(key: String): CallRow? = rows("key = ?", key).firstOrNull()
  fun last(): CallRow? = rows("1 = 1", order = "at DESC", limit = 1).firstOrNull()
  fun due(now: Long): List<CallRow> = rows("state IN ('ASK', 'WAIT', 'READY') AND until <= ?", "$now")
  fun toReport(): List<CallRow> = rows("report IS NOT NULL AND recovery IS NOT NULL")
  fun stuck(before: Long): List<CallRow> = rows("state = 'SENDING' AND updated < ?", "$before")
  fun nextWake(now: Long): Long = rows("state IN ('ASK', 'WAIT', 'READY') AND until > ?", "$now", order = "until", limit = 1).firstOrNull()?.until ?: 0L
  fun waiting(): Int = readableDatabase.rawQuery("SELECT count(*) FROM calls WHERE state <> 'DONE' OR report IS NOT NULL", null).use { it.moveToFirst(); it.getInt(0) }

  private fun rows(where: String, vararg args: String, order: String = "at", limit: Int = 100): List<CallRow> =
    readableDatabase.rawQuery("SELECT * FROM calls WHERE $where ORDER BY $order LIMIT $limit", args).use { c -> buildList { while (c.moveToNext()) add(c.row()) } }

  private fun Cursor.row(): CallRow {
    fun i(n: String) = getColumnIndexOrThrow(n)
    fun text(n: String): String? = if (isNull(i(n))) null else getString(i(n))
    return CallRow(
      key = getString(i("key")), number = text("number"), shown = getString(i("shown")), rejected = getInt(i("rejected")) == 1, at = getLong(i("at")),
      ring = if (isNull(i("ring"))) null else getDouble(i("ring")), account = text("account"), contact = if (isNull(i("contact"))) null else getInt(i("contact")) == 1,
      state = State.valueOf(getString(i("state"))), until = getLong(i("until")), recovery = text("recovery"), text = text("text"), tries = getInt(i("tries")),
      parts = getInt(i("parts")), ok = getInt(i("ok")), ko = getInt(i("ko")), delivered = getInt(i("delivered")), report = text("report"), error = text("error"),
      outcome = getString(i("outcome")), ready = getLong(i("ready")), updated = getLong(i("updated")),
    )
  }

  fun update(key: String, vararg values: Pair<String, Any?>) {
    writableDatabase.update("calls", content(values), "key = ?", arrayOf(key))
  }

  /** Change d'état seulement si l'appel est encore dans l'état attendu. C'est ce qui interdit deux envois pour un même appel. */
  fun claim(key: String, from: State, to: State, vararg values: Pair<String, Any?>): Boolean =
    writableDatabase.update("calls", content(values).apply { put("state", to.name) }, "key = ? AND state = ?", arrayOf(key, from.name)) == 1

  /** Terminé : le numéro et le texte n'ont plus de raison d'être gardés sur le téléphone. */
  fun finish(key: String, outcome: String, vararg values: Pair<String, Any?>) =
    update(key, "state" to State.DONE.name, "outcome" to outcome, "number" to null, "text" to null, "until" to 0L, *values)

  /** Compte un morceau de SMS, sans perdre un résultat arrivé en même temps. */
  fun count(key: String, column: String, error: String? = null) {
    require(column in setOf("ok", "ko", "delivered"))
    writableDatabase.execSQL("UPDATE calls SET $column = $column + 1, error = coalesce(?, error), updated = ? WHERE key = ?", arrayOf<Any?>(error, System.currentTimeMillis(), key))
  }

  fun forgetOld() {
    writableDatabase.delete("calls", "state = 'DONE' AND at < ?", arrayOf("${System.currentTimeMillis() - 30L * 86_400_000}"))
  }

  fun clear() {
    writableDatabase.delete("calls", null, null)
    writableDatabase.delete("kv", "k <> ?", arrayOf(INSTALL))
  }

  private fun content(values: Array<out Pair<String, Any?>>) = ContentValues().apply {
    for ((k, v) in values) when (v) {
      null -> putNull(k)
      is Long -> put(k, v)
      is Int -> put(k, v)
      is Boolean -> put(k, if (v) 1 else 0)
      else -> put(k, v.toString())
    }
    put("updated", System.currentTimeMillis())
  }

  companion object {
    const val INSTALL = "installation"
    const val TOKEN = "jeton"
    const val ON = "actif"
    const val SITE = "site"
    const val SINCE = "depuis"              // les appels d'avant l'activation ne reçoivent jamais de SMS
    const val READ_UNTIL = "lu"             // jusqu'où le journal a déjà été lu
    const val REJECTED = "refuses"
    const val SIM = "sim"
    const val RING_START = "sonnerie_debut"
    const val RING_END = "sonnerie_fin"
    const val CHECKED = "controle"
    const val SERVER = "serveur"
    const val LANG = "langue"               // celle de l'entreprise, donnée par Veanio
    const val LAST_CALL = "dernier_appel"
    const val LAST_SMS = "dernier_sms"
    const val LAST_ERROR = "derniere_erreur"

    @Volatile private var instance: Store? = null
    fun of(context: Context): Store = instance ?: synchronized(this) { instance ?: Store(context.applicationContext).also { instance = it } }
  }

  /** Dernier événement, pour l'écran de diagnostic. */
  fun note(k: String, vararg values: Pair<String, Any?>) {
    set(k, JSONObject().apply { put("at", System.currentTimeMillis()); values.forEach { (n, v) -> put(n, v ?: JSONObject.NULL) } }.toString())
  }
}

/** Chiffrement AES-GCM avec une clé créée et gardée par le Keystore Android. */
internal object Vault {
  private const val ALIAS = "veanio_appels"

  private fun key(): SecretKey {
    val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    (store.getKey(ALIAS, null) as? SecretKey)?.let { return it }
    return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply {
      init(
        KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
          .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build(),
      )
    }.generateKey()
  }

  fun seal(plain: String): String {
    val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.ENCRYPT_MODE, key()) }
    return "${encode(cipher.iv)}:${encode(cipher.doFinal(plain.toByteArray()))}"
  }

  fun open(sealed: String): String {
    val (iv, data) = sealed.split(":").map { Base64.decode(it, Base64.NO_WRAP) }
    val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, iv)) }
    return String(cipher.doFinal(data))
  }

  private fun encode(b: ByteArray) = Base64.encodeToString(b, Base64.NO_WRAP)
}
