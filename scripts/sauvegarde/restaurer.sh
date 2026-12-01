#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════════════════
# Restauration RÉELLE d'une sauvegarde — dans une base NEUVE, jamais par-dessus
# ═══════════════════════════════════════════════════════════════════════════
# Usage :
#   PHRASE_SAUVEGARDE=… scripts/sauvegarde/restaurer.sh <fichier .archive.gz.enc> <uri cible> <base neuve>
#
# Exemple :
#   PHRASE_SAUVEGARDE='…' scripts/sauvegarde/restaurer.sh \
#     ~/Téléchargements/vit-auto-2026-12-02T0230Z.archive.gz.enc \
#     'mongodb+srv://admin:…@vit-auto.obhin09.mongodb.net' vit_auto_restauree_20261202
#
# Garde-fous :
#   - la base cible doit porter un AUTRE nom que la base sauvegardée (en
#     production : « test ») et être VIDE — le script ne remplace jamais rien ;
#   - le manifeste (même nom, .manifeste.json) doit être à côté du fichier : la
#     restauration est vérifiée collection par collection avant d'annoncer
#     qu'elle a réussi.
# Basculer ensuite la production sur la base restaurée = changer le nom de base
# dans MONGO_URI sur Render (voir docs/sauvegarde-base.md). Ce script ne le
# fait pas : c'est une décision humaine.
set -euo pipefail

ENC=${1:?"usage : restaurer.sh <fichier.enc> <uri cible> <base neuve>"}
URI=${2:?"uri cible manquante"}
CIBLE=${3:?"nom de la base neuve manquant"}
: "${PHRASE_SAUVEGARDE:?PHRASE_SAUVEGARDE absente}"

MANIFESTE=${ENC%.archive.gz.enc}.manifeste.json
[ -f "$MANIFESTE" ] || { echo "✗ manifeste introuvable : $MANIFESTE"; exit 1; }
MANIFESTE_ABS="$(cd "$(dirname "$MANIFESTE")" && pwd)/$(basename "$MANIFESTE")"
BASE=$(node -e 'console.log(require(process.argv[1]).base)' "$MANIFESTE_ABS")

if [ "$CIBLE" = "$BASE" ]; then
  echo "✗ la base cible porte le nom de la base sauvegardée ($BASE) : refus. Choisissez un nom neuf."; exit 1
fi

OUTILS_NODE=${OUTILS_NODE:-$(cd "$(dirname "$0")/../../server" && pwd)}
export OUTILS_NODE
NON_VIDE=$(node --input-type=module -e '
import path from "node:path"; import { createRequire } from "node:module";
const { MongoClient } = createRequire(path.join(process.env.OUTILS_NODE, "noop.js"))("mongodb");
const c = new MongoClient(process.argv[1]); await c.connect();
const n = (await c.db(process.argv[2]).listCollections({}, { nameOnly: true }).toArray()).length;
await c.close(); console.log(n);' "$URI" "$CIBLE")
if [ "$NON_VIDE" != "0" ]; then
  echo "✗ la base $CIBLE existe déjà ($NON_VIDE collections) : refus. Choisissez un nom neuf."; exit 1
fi

EMPREINTE=$( (sha256sum "$ENC" 2>/dev/null || shasum -a 256 "$ENC") | cut -d' ' -f1)
ATTENDUE=$(node -e 'console.log(require(process.argv[1]).sha256)' "$MANIFESTE_ABS")
[ "$EMPREINTE" = "$ATTENDUE" ] || { echo "✗ empreinte différente du manifeste — fichier altéré ou incomplet"; exit 1; }

CLAIR=$(mktemp)
trap 'rm -f "$CLAIR"' EXIT
openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -md sha256 \
  -in "$ENC" -out "$CLAIR" -pass env:PHRASE_SAUVEGARDE \
  || { echo "✗ déchiffrement impossible (phrase différente ?)"; exit 1; }

echo "→ restauration de $(basename "$ENC") dans la base $CIBLE…"
mongorestore --uri="$URI" --archive="$CLAIR" --gzip --nsFrom="$BASE.*" --nsTo="$CIBLE.*" --quiet

node "$(dirname "$0")/comparerRestauration.mjs" "$MANIFESTE" "$URI" "$CIBLE"
echo "✓ base $CIBLE prête. Pour y basculer la production : docs/sauvegarde-base.md, section « Basculer »."
