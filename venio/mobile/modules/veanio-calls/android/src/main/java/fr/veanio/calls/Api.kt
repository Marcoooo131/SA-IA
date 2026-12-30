package fr.veanio.calls

import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

/** Veanio injoignable (pas de réseau, serveur occupé) : on réessaiera. */
internal class Unreachable(message: String) : IOException(message)

/** Ce téléphone n'est plus relié au compte : déconnecté, ou remplacé par un autre. */
internal class PhoneUnknown : IOException("Téléphone non relié")

/** Demande refusée par Veanio : inutile de la répéter. */
internal class Refused(message: String) : IOException(message)

internal class Api(private val site: String, private val token: String, private val lang: String? = null) {

  fun post(path: String, body: JSONObject = JSONObject()): JSONObject {
    val c = URL("$site/api/telephony/app/$path").openConnection() as HttpURLConnection
    try {
      c.requestMethod = "POST"
      c.connectTimeout = 12_000
      c.readTimeout = 20_000
      c.instanceFollowRedirects = false      // le jeton ne part jamais vers une autre adresse
      c.doOutput = true
      c.setRequestProperty("Authorization", "Bearer $token")
      c.setRequestProperty("Content-Type", "application/json")
      c.setRequestProperty("Accept", "application/json")
      if (lang != null) c.setRequestProperty("X-Veanio-Langue", lang)      // les raisons arrivent dans cette langue
      c.outputStream.use { it.write(body.toString().toByteArray()) }
      val code = c.responseCode
      val text = (if (code < 400) c.inputStream else c.errorStream)?.use { it.readBytes().decodeToString() }.orEmpty()
      return when {
        code in 200..299 -> JSONObject(text)
        code == 401 -> throw PhoneUnknown()
        code in 400..499 && code != 408 && code != 429 -> throw Refused("Demande refusée par Veanio ($code)")
        else -> throw Unreachable("Veanio indisponible ($code)")
      }
    } catch (e: PhoneUnknown) { throw e } catch (e: Refused) { throw e } catch (e: Unreachable) { throw e } catch (e: Exception) {
      throw Unreachable("Pas de connexion internet")
    } finally {
      c.disconnect()
    }
  }
}
