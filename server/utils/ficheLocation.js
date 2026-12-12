// Fiche location complète (exploitant, 2026-12-12) : kilométrage, carburant,
// assurance, âge + années de permis OBLIGATOIRES et affichés au client ;
// livraison au choix du loueur. Même principe que utils/ficheChauffeur.js.
//
// Les MONTANTS (prixKmSup, franchise, livraisonForfait, livraisonPrixKm) sont
// dans la devise de l'annonce et passent par utils/prixAnnonce.js
// (CHAMPS_PRIX) — ce module ne traite que le reste.
//
// `exiger` : le formulaire actuel envoie `ficheLocation: 2` et doit tout
// renseigner. Une application mobile déjà installée (ancien format) continue
// de publier : ses valeurs sont seulement contrôlées si elles sont présentes.

export const POLITIQUES_CARBURANT = Object.freeze({
  plein_plein: "Plein au départ, plein au retour",
  meme_niveau: "Même niveau au retour qu'au départ",
  prepaye: "Plein prépayé, rendu au niveau souhaité",
});
export const VERSION_FICHE_LOCATION = 2;

const vide = (v) => v === undefined || v === null || v === "";
const entier = (v, min, max) => {
  if (vide(v)) return null;
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= min && n <= max ? n : NaN;
};
const booleen = (v) => (v === true || v === "true" ? true : v === false || v === "false" ? false : null);

/**
 * @returns {{ champs: object, erreurs: string[] }} champs à enregistrer (seuls
 *   ceux présents dans `body`) et erreurs lisibles par le loueur.
 */
export function normaliserFicheLocation(body = {}, { exiger = false } = {}) {
  const champs = {};
  const erreurs = [];
  const present = (k) => body[k] !== undefined;

  // ── Kilométrage ──
  if (present("kmIllimite")) champs.kmIllimite = booleen(body.kmIllimite);
  if (present("kmParJour")) {
    const km = entier(body.kmParJour, 1, 5000);
    if (Number.isNaN(km)) erreurs.push("Kilométrage inclus par jour : un nombre entre 1 et 5 000 km.");
    else champs.kmParJour = km;
  }
  if (champs.kmIllimite === true) champs.kmParJour = null;
  if (exiger) {
    if (champs.kmIllimite == null) erreurs.push("Précisez le kilométrage : illimité ou limité (km inclus par jour).");
    else if (champs.kmIllimite === false && !champs.kmParJour) erreurs.push("Kilométrage limité : indiquez les km inclus par jour.");
    else if (champs.kmIllimite === false && !(Number(body.prixKmSupEntered ?? body.prixKmSup) > 0)) erreurs.push("Kilométrage limité : indiquez le prix du kilomètre supplémentaire.");
  }

  // ── Carburant ──
  if (present("fuelPolicy")) {
    if (vide(body.fuelPolicy)) champs.fuelPolicy = null;
    else if (POLITIQUES_CARBURANT[body.fuelPolicy]) champs.fuelPolicy = body.fuelPolicy;
    else if (exiger) erreurs.push("Politique carburant inconnue.");
    // Ancien format (texte libre d'une application installée) : conservé tel quel.
    else champs.fuelPolicy = String(body.fuelPolicy).slice(0, 120);
  }
  if (exiger && !POLITIQUES_CARBURANT[champs.fuelPolicy]) erreurs.push("Précisez la politique carburant (plein/plein, même niveau ou prépayé).");

  // ── Assurance ──
  if (present("insuranceIncluded")) {
    const b = booleen(body.insuranceIncluded);
    if (b !== null) champs.insuranceIncluded = b;
  }
  if (exiger && booleen(body.insuranceIncluded) === null) erreurs.push("Précisez si l'assurance est incluse dans le prix.");

  // ── Âge et permis ──
  if (present("ageMin")) {
    const a = entier(body.ageMin, 18, 99);
    if (Number.isNaN(a)) erreurs.push("Âge minimum : entre 18 et 99 ans.");
    else if (a != null) champs.ageMin = a;
  }
  if (present("permisAnneesMin")) {
    const p = entier(body.permisAnneesMin, 0, 50);
    if (Number.isNaN(p)) erreurs.push("Années de permis : un nombre entre 0 et 50.");
    else champs.permisAnneesMin = p;
  }
  if (exiger) {
    if (vide(body.ageMin)) erreurs.push("Indiquez l'âge minimum du conducteur.");
    if (vide(body.permisAnneesMin)) erreurs.push("Indiquez le nombre d'années de permis exigé (0 si aucun).");
  }

  // ── Livraison (au choix du loueur) ──
  if (present("livraisonActive")) champs.livraisonActive = booleen(body.livraisonActive);
  for (const [k, max, lib] of [["livraisonRayonVilleKm", 200, "Rayon couvert par le forfait"], ["livraisonRayonMaxKm", 2000, "Distance maximale de livraison"]]) {
    if (!present(k)) continue;
    const v = entier(body[k], 1, max);
    if (Number.isNaN(v)) erreurs.push(`${lib} : un nombre entre 1 et ${max} km.`);
    else champs[k] = v;
  }
  if (champs.livraisonActive === true) {
    const forfait = Number(body.livraisonForfaitEntered ?? body.livraisonForfait);
    if (!(forfait >= 0) || vide(body.livraisonForfaitEntered ?? body.livraisonForfait)) erreurs.push("Livraison : indiquez le prix de la livraison en ville (0 si offerte).");
    if (champs.livraisonRayonVilleKm == null) champs.livraisonRayonVilleKm = 15;
    if (champs.livraisonRayonMaxKm != null && champs.livraisonRayonMaxKm < champs.livraisonRayonVilleKm) {
      erreurs.push("Livraison : la distance maximale doit être au moins égale au rayon du forfait.");
    }
  }
  if (exiger && champs.livraisonActive == null) erreurs.push("Précisez si vous livrez le véhicule au client.");

  return { champs, erreurs };
}

/** Lignes « Bon à savoir » lisibles par le client (mêmes libellés partout). */
export function resumeConditionsLocation(v, symbole = "") {
  if (!v) return [];
  const m = (x) => `${Number(x).toLocaleString("fr-FR")}${symbole ? ` ${symbole}` : ""}`;
  const l = [];
  if (v.kmIllimite === true) l.push("Kilométrage illimité");
  else if (v.kmIllimite === false && v.kmParJour) l.push(`${v.kmParJour} km inclus par jour${v.prixKmSup > 0 ? `, puis ${m(v.prixKmSup)} / km` : ""}`);
  if (POLITIQUES_CARBURANT[v.fuelPolicy]) l.push(`Carburant : ${POLITIQUES_CARBURANT[v.fuelPolicy].toLowerCase()}`);
  if (v.insuranceIncluded === true) l.push(`Assurance incluse${v.franchise > 0 ? ` (franchise ${m(v.franchise)})` : ""}`);
  else if (v.insuranceIncluded === false) l.push("Assurance non incluse");
  if (v.ageMin) l.push(`Conducteur : ${v.ageMin} ans minimum${v.permisAnneesMin ? `, ${v.permisAnneesMin} an${v.permisAnneesMin > 1 ? "s" : ""} de permis` : ""}`);
  if (v.livraisonActive === true) {
    const rayon = v.livraisonRayonVilleKm || 15;
    l.push(`Livraison : ${Number(v.livraisonForfait) > 0 ? m(v.livraisonForfait) : "offerte"} jusqu'à ${rayon} km${v.livraisonPrixKm > 0 ? `, puis ${m(v.livraisonPrixKm)} / km` : ""}${v.livraisonRayonMaxKm ? ` (${v.livraisonRayonMaxKm} km au plus)` : ""}`);
  } else if (v.livraisonActive === false) l.push("Retrait en agence uniquement, pas de livraison");
  return l;
}
