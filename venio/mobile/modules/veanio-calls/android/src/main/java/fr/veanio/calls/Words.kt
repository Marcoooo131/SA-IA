package fr.veanio.calls

/** Notifications dans la langue de l'entreprise. Les autres textes du module sont traduits par l'écran qui les affiche. */
internal object Words {
  /** Rend le texte dans la langue demandée ; {0} est remplacé par [value]. Un texte sans traduction reste en français. */
  fun say(lang: String?, text: String, value: String = ""): String =
    (if (lang == "pt") PT[text] ?: text.replace("Refusé par l'opérateur", "Recusado pela operadora").replace("(code ", "(código ") else text).replace("{0}", value)

  private val PT = mapOf(
    "Appel manqué : réponse prête" to "Chamada perdida: resposta pronta",
    "Touchez pour envoyer le SMS au {0}." to "Toque para enviar o SMS para {0}.",
    "SMS non parti" to "SMS não enviado",
    "Pensez à rappeler {0}." to "Lembre-se de ligar de volta para {0}.",
    "votre client" to "o seu cliente",
    "Réponse automatique arrêtée" to "Resposta automática parada",
    "Ce téléphone n'est plus relié à Veanio. Ouvrez l'application pour la réactiver." to "Este telemóvel já não está ligado ao Veanio. Abra a aplicação para a reativar.",
    "Appels manqués" to "Chamadas perdidas",
    "Réponses à envoyer et SMS non partis" to "Respostas por enviar e SMS não enviados",
    // Raisons d'un SMS non parti
    "Trop de temps écoulé depuis l'appel" to "Passou demasiado tempo desde a chamada",
    "Autorisation d'envoyer des SMS retirée" to "Autorização para enviar SMS retirada",
    "Envoi refusé par le téléphone" to "Envio recusado pelo telemóvel",
    "Mode avion ou réseau mobile coupé" to "Modo de avião ou rede móvel desligada",
    "Pas de réseau mobile" to "Sem rede móvel",
    "Envoi bloqué par le téléphone (trop de SMS ou refus)" to "Envio bloqueado pelo telemóvel (demasiados SMS ou recusa)",
    "Numéro non autorisé par la carte SIM" to "Número não autorizado pelo cartão SIM",
    "Carte SIM absente ou service SMS indisponible" to "Sem cartão SIM ou serviço de SMS indisponível",
  )
}
