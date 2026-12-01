#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════════════════
# Restauration d'ESSAI d'une sauvegarde — chaque nuit, juste après l'export
# ═══════════════════════════════════════════════════════════════════════════
# Une sauvegarde jamais restaurée n'est qu'une supposition. Ce script prend le
# fichier CHIFFRÉ (celui qui sera stocké), le déchiffre, le restaure dans une
# base jetable et compare chaque collection au manifeste.
#
# Usage :
#   PHRASE_SAUVEGARDE=… URI_VERIFICATION=mongodb://localhost:27017 \
#     scripts/sauvegarde/verifierRestauration.sh <dossier contenant .enc et .manifeste.json>
#
# URI_VERIFICATION doit désigner un serveur JETABLE (conteneur de la tâche,
# serveur local) : le script refuse une URI Atlas.
set -euo pipefail

DOSSIER=${1:?"usage : verifierRestauration.sh <dossier>"}
: "${PHRASE_SAUVEGARDE:?PHRASE_SAUVEGARDE absente}"
: "${URI_VERIFICATION:?URI_VERIFICATION absente}"
case "$URI_VERIFICATION" in
  *mongodb.net*) echo "✗ URI_VERIFICATION pointe vers Atlas — la restauration d'essai se fait sur un serveur jetable."; exit 1 ;;
esac

ENC=$(ls -t "$DOSSIER"/*.archive.gz.enc | head -1)
MANIFESTE=${ENC%.archive.gz.enc}.manifeste.json
[ -f "$MANIFESTE" ] || { echo "✗ manifeste introuvable pour $(basename "$ENC")"; exit 1; }

EMPREINTE=$( (sha256sum "$ENC" 2>/dev/null || shasum -a 256 "$ENC") | cut -d' ' -f1)
ATTENDUE=$(node -e 'console.log(require(process.argv[1]).sha256)' "$(cd "$(dirname "$MANIFESTE")" && pwd)/$(basename "$MANIFESTE")")
[ "$EMPREINTE" = "$ATTENDUE" ] || { echo "✗ empreinte SHA-256 différente du manifeste — fichier altéré"; exit 1; }

BASE=$(node -e 'console.log(require(process.argv[1]).base)' "$(cd "$(dirname "$MANIFESTE")" && pwd)/$(basename "$MANIFESTE")")
CIBLE=verif_restauration
CLAIR=$(mktemp)
trap 'rm -f "$CLAIR"' EXIT

openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -md sha256 \
  -in "$ENC" -out "$CLAIR" -pass env:PHRASE_SAUVEGARDE \
  || { echo "✗ déchiffrement impossible (phrase différente ?)"; exit 1; }

mongorestore --uri="$URI_VERIFICATION" --archive="$CLAIR" --gzip --drop \
  --nsFrom="$BASE.*" --nsTo="$CIBLE.*" --quiet

node "$(dirname "$0")/comparerRestauration.mjs" "$MANIFESTE" "$URI_VERIFICATION" "$CIBLE"
