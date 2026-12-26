| Scénario | Résultat | Détail |
|---|---|---|
| Appel manqué classique, application fermée | réussi | processus avant l'appel : aucun ; SMS confirmé 12 s après le début de l'appel |
| SMS déjà envoyé pour le même appel : aucun doublon | réussi | journal relu trois fois |
| Deux appels successifs du même numéro : un seul SMS | réussi | trois appels dans l'historique, un seul SMS |
| Appel répondu : aucun SMS | réussi |  |
| Appel refusé : aucun SMS par défaut, un SMS si l'option est activée | réussi |  |
| Numéro masqué : jamais de SMS | réussi | détecté par le seul changement du journal d'appels |
| Numéro déjà présent dans le CRM : fiche associée, prénom dans le message, aucun doublon | réussi |  |
| Numéro inconnu : message sans trace de la variable, fiche créée sur demande | réussi |  |
| Contact personnel du téléphone : aucun SMS par défaut | réussi |  |
| Téléphone en veille profonde : le SMS part quand même | réussi | Now forced in to deep idle mode |
| Absence de réseau internet : le SMS part au retour de la connexion | réussi | 3 s après le retour du réseau |
| Appel hors horaires : réponse à la réouverture | réussi | envoyé 3.1 min après l'appel |
| Autorisation SMS refusée : message préparé, jamais annoncé comme envoyé | réussi |  |
| Autorisation du journal d'appels refusée : rien n'est envoyé, le diagnostic le dit | réussi |  |
| Téléphone redémarré : la détection reprend sans ouvrir l'application | réussi |  |
| Bouton « Tester le SMS » : vrai résultat du réseau | réussi |  |
