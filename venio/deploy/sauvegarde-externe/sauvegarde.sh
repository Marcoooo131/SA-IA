#!/usr/bin/env bash
# Copie chiffrée de la base Veanio, puis essai de restauration dans une base vide.
# Variables : BASE_URL (connexion Supabase « Session pooler »), PHRASE (phrase de chiffrement, à garder hors de GitHub).
# Usage : ./sauvegarde.sh sauver fichier.gpg   |   ./sauvegarde.sh essayer fichier.gpg URL_BASE_VIDE
set -euo pipefail
: "${PHRASE:?Il manque la phrase de chiffrement (secret PHRASE).}"
[ "${#PHRASE}" -ge 20 ] || { echo "La phrase de chiffrement doit faire au moins 20 caractères." >&2; exit 1; }
gpg_() { gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-fd 3 "$@" 3<<<"$PHRASE"; }
case "${1:-}" in
  sauver)
    : "${BASE_URL:?Il manque l adresse de la base (secret BASE_URL).}"
    tmp=$(mktemp); trap 'rm -f "$tmp"' EXIT
    # Schéma public seulement : les copies internes (schéma backup) et les tables propres à Supabase sont inutiles ici.
    # Sessions et jetons de connexion : structure gardée, contenu exclu.
    pg_dump "$BASE_URL" --format=custom --schema=public --no-owner --no-privileges \
      --exclude-table-data=public.user_session --exclude-table-data=public.account_token --file="$tmp"
    gpg_ --symmetric --cipher-algo AES256 --output "$2" "$tmp"
    echo "Copie chiffrée : $(du -h "$2" | cut -f1)" ;;
  essayer)
    tmp=$(mktemp); trap 'rm -f "$tmp" "$tmp.liste"' EXIT   # la copie déchiffrée ne reste jamais sur le disque
    gpg_ --decrypt --output "$tmp" "$2"
    # Extensions au même endroit que dans la base d'origine (Supabase les range souvent dans le schéma « extensions »).
    pg_restore --schema-only -f "$tmp.liste" "$tmp"
    where=public; if grep -q 'extensions\.citext' "$tmp.liste"; then where=extensions; fi
    for e in citext btree_gist pgcrypto; do
      psql "$3" -q -v ON_ERROR_STOP=1 -c "SET client_min_messages = warning; CREATE SCHEMA IF NOT EXISTS $where; CREATE EXTENSION IF NOT EXISTS $e SCHEMA $where;"
    done
    psql "$3" -q -c 'CREATE ROLE venio_app NOLOGIN' 2>/dev/null || true   # les règles de cloisonnement citent ce rôle
    pg_restore -l "$tmp" | grep -v ' SCHEMA - public ' > "$tmp.liste"
    pg_restore --dbname="$3" --no-owner --no-privileges --use-list="$tmp.liste" --exit-on-error --single-transaction "$tmp"
    psql "$3" -At -v ON_ERROR_STOP=1 -c "SELECT 'Restauration réussie : ' || (SELECT count(*) FROM tenant) || ' entreprises, ' || (SELECT count(*) FROM contact) || ' demandes, ' || (SELECT count(*) FROM booking) || ' rendez-vous'" ;;
  *) sed -n '2,5p' "$0"; exit 1 ;;
esac
