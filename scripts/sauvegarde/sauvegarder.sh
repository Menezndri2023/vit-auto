#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════════════════
# Sauvegarde de la base VIT AUTO — export complet, chiffré (2026-12-01)
# ═══════════════════════════════════════════════════════════════════════════
# Usage :
#   MONGO_URI_SAUVEGARDE=… PHRASE_SAUVEGARDE=… scripts/sauvegarde/sauvegarder.sh <dossier>
#
# Produit dans <dossier> :
#   vit-auto-<horodatage>.archive.gz.enc   export mongodump --gzip, chiffré
#                                          AES-256 (clé dérivée PBKDF2 de la phrase)
#   vit-auto-<horodatage>.manifeste.json   base, nombre de documents par
#                                          collection (relevé dans le journal de
#                                          mongodump : exactement ce que contient
#                                          l'archive), empreinte SHA-256
#
# Le dépôt GitHub est PUBLIC et ses journaux d'exécution aussi : rien de ce qui
# décrit les données (noms de collections, effectifs) n'est écrit sur la
# sortie standard — seulement un résumé. Aucune archive en clair ne survit au
# script.
set -euo pipefail

SORTIE=${1:?"usage : sauvegarder.sh <dossier de sortie>"}
: "${MONGO_URI_SAUVEGARDE:?MONGO_URI_SAUVEGARDE absente}"
: "${PHRASE_SAUVEGARDE:?PHRASE_SAUVEGARDE absente}"
MIN_COLLECTIONS=${MIN_COLLECTIONS:-10}

if [ "${#PHRASE_SAUVEGARDE}" -lt 20 ]; then
  echo "✗ PHRASE_SAUVEGARDE trop courte (20 caractères au minimum)."; exit 1
fi

mkdir -p "$SORTIE"

# Diagnostic de FORME de l'adresse, sans jamais afficher le mot de passe (les
# journaux GitHub de ce dépôt sont publics). Trois saisies fausses d'affilée
# le 2026-12-01 n'ont produit que « bad auth » : ce bloc dit ce qui cloche.
node - <<'EOF' || exit 1
const brut = process.env.MONGO_URI_SAUVEGARDE;
const pb = [];
if (brut !== brut.trim()) pb.push("espace ou retour à la ligne au début ou à la fin");
if (/^["']|["']$/.test(brut.trim())) pb.push("guillemets autour de l'adresse");
const uri = brut.trim().replace(/^["']|["']$/g, "");
const m = uri.match(/^(mongodb(?:\+srv)?):\/\/([^@/]*)@([^/?]+)(\/[^?]*)?/);
if (/^mongodb:\/\/(127\.0\.0\.1|localhost)[:/]/.test(uri)) { /* serveur local d'essai, sans identifiants */ }
else if (!/^mongodb(\+srv)?:\/\//.test(uri)) pb.push("ne commence pas par mongodb+srv://");
else if ((uri.split("//")[1] || "").split("/")[0].split("@").length > 2) pb.push("plusieurs « @ » : le mot de passe contient un @ non encodé");
else if (!m) pb.push("forme attendue : mongodb+srv://utilisateur:motdepasse@hôte/base");
else {
  const [, , cred, hote, chemin] = m;
  const i = cred.indexOf(":");
  const user = i < 0 ? cred : cred.slice(0, i);
  const mdp = i < 0 ? "" : cred.slice(i + 1);
  if (i < 0 || !mdp) pb.push("aucun mot de passe après « utilisateur: »");
  if (/[<>]/.test(cred)) pb.push("le texte modèle <…> est resté dans l'adresse");
  if (/[:/?#\[\]\s]/.test(mdp)) pb.push("le mot de passe contient un caractère réservé (: / ? # [ ] ou espace)");
  if (/%(?![0-9A-Fa-f]{2})/.test(mdp)) pb.push("le mot de passe contient un % non encodé");
  console.log(`  adresse lue : utilisateur « ${decodeURIComponent(user)} », hôte ${hote}, base « ${(chemin || "/").slice(1) || "(aucune)"} »`);
  if (!chemin || chemin === "/") pb.push("aucun nom de base à la fin (attendu : /test)");
}
if (pb.length) { console.log("✗ MONGO_URI_SAUVEGARDE mal formée :"); pb.forEach((p) => console.log("  - " + p)); process.exit(1); }
EOF

NOM="vit-auto-$(date -u +%Y-%m-%dT%H%MZ)"
ARCHIVE="$SORTIE/$NOM.archive.gz"
JOURNAL="$SORTIE/.mongodump.log"
trap 'rm -f "$ARCHIVE" "$JOURNAL"' EXIT

if ! mongodump --uri="$MONGO_URI_SAUVEGARDE" --archive="$ARCHIVE" --gzip 2> "$JOURNAL"; then
  # Le journal peut contenir l'hôte : seules les lignes d'erreur sont montrées,
  # sans l'URI (mongodump ne l'affiche jamais en entier, mot de passe compris).
  echo "✗ mongodump a échoué :"; grep -iE "error|failed" "$JOURNAL" | sed -E 's#mongodb(\+srv)?://[^ ]*#<uri>#g' | tail -5
  if grep -q "bad auth" "$JOURNAL"; then
    echo "  → Atlas refuse ce couple utilisateur / mot de passe. Vérifiez dans Atlas › Database Access que l'utilisateur"
    echo "    ci-dessus existe DANS LE PROJET du cluster vit-auto, en authentification par mot de passe (SCRAM),"
    echo "    sans restriction à un autre cluster, et que le mot de passe est celui de l'adresse."
  fi
  exit 1
fi

# Manifeste : ce que mongodump dit avoir écrit, collection par collection.
node - "$JOURNAL" "$SORTIE/$NOM.manifeste.json" "$NOM" <<'EOF'
const fs = require("fs");
const [journal, sortie, nom] = process.argv.slice(2);
const collections = {};
let base = null;
for (const m of fs.readFileSync(journal, "utf8").matchAll(/done dumping ([^.\s]+)\.(\S+) \((\d+) documents?\)/g)) {
  base = m[1];
  collections[m[2]] = Number(m[3]);
}
fs.writeFileSync(sortie, JSON.stringify({ nom, base, creeLe: new Date().toISOString(), collections }, null, 2));
EOF

NB=$(node -e 'const m=require(process.argv[1]); console.log(Object.keys(m.collections).length)' "$(cd "$SORTIE" && pwd)/$NOM.manifeste.json")
if [ "$NB" -lt "$MIN_COLLECTIONS" ]; then
  # Garde contre le faux « tout va bien » : une URI vers une base vide ou
  # mal nommée produit une archive valide… et vide.
  echo "✗ seulement $NB collection(s) exportée(s) (minimum $MIN_COLLECTIONS) — mauvaise base ?"; exit 1
fi

openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -md sha256 -salt \
  -in "$ARCHIVE" -out "$ARCHIVE.enc" -pass env:PHRASE_SAUVEGARDE

EMPREINTE=$( (sha256sum "$ARCHIVE.enc" 2>/dev/null || shasum -a 256 "$ARCHIVE.enc") | cut -d' ' -f1)
node -e '
const fs=require("fs"); const [f,e,t]=process.argv.slice(1);
const m=JSON.parse(fs.readFileSync(f,"utf8")); m.sha256=e; m.tailleOctets=Number(t);
fs.writeFileSync(f, JSON.stringify(m,null,2));' "$SORTIE/$NOM.manifeste.json" "$EMPREINTE" "$(wc -c < "$ARCHIVE.enc" | tr -d ' ')"

echo "✓ sauvegarde $NOM : $NB collections, $(( $(wc -c < "$ARCHIVE.enc") / 1024 )) Ko chiffrés"
