// ── Fiche chauffeur complète (pôle Chauffeur, exploitant 2026-12-12) ───────
//
// Champs ajoutés à la fiche pour que le client sache exactement ce qu'il
// réserve et que l'administration puisse décider sur pièces :
//   · heures comprises dans une journée (8 h par défaut, chaque chauffeur fixe
//     les siennes) et prix de l'heure au-delà ;
//   · expérience en années, date de fin de validité du permis ;
//   · jours et plage horaire, service de nuit ;
//   · villes couvertes (liste du pays), longue distance acceptée ;
//   · véhicule détaillé (profil « avec véhicule ») ;
//   · ce que comprend le prix — carburant, péage, parking : OBLIGATOIRE ;
//   · attente gratuite et prix de l'attente au-delà ;
//   · options (siège enfant, accueil pancarte…).
//
// `normaliserFicheChauffeur` ne lit que les champs PRÉSENTS dans la requête
// (une modification partielle ne remet rien à zéro) ; `exiger` liste les
// contrôles de PUBLICATION (création) — une fiche d'avant le 12/12 reste
// modifiable sans tout ressaisir, l'administration voit ce qui manque.

export const JOURS = ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"];
export const OPTIONS_CHAUFFEUR = ["siege_enfant", "pancarte_accueil", "wifi", "eau", "accessibilite_pmr"];
export const HEURES_PAR_JOURNEE_DEFAUT = 8;
const HEURE = /^([01]\d|2[0-3]):[0-5]\d$/;

const present = (v) => v !== undefined;
const vide = (v) => v === undefined || v === null || v === "";
const entier = (v, min, max) => {
  if (vide(v)) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= min && n <= max ? Math.round(n) : NaN;
};
const booleen = (v) => (v === true || v === "true" ? true : v === false || v === "false" ? false : null);
const texte = (v, max) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

/**
 * @param {object} body           corps de la requête (montants déjà normalisés dans la devise du pays)
 * @param {object} o
 * @param {boolean} o.exiger      contrôles de publication (création)
 * @param {boolean} o.vehiculePersonnel
 * @returns {{ error: string|null, champs: object }}
 */
export function normaliserFicheChauffeur(body = {}, { exiger = false, vehiculePersonnel = false } = {}) {
  const champs = {};
  const err = (m) => ({ error: m, champs: {} });
  // Application mobile d'avant le 12/12 (exploitant, 2026-12-16) : elle
  // embarque l'ancien formulaire, qui n'envoie ni les jours ni ce que comprend
  // le prix — toute publication chauffeur y était refusée. Ces deux champs
  // ABSENTS (et non vides) désignent cet ancien formulaire : la fiche est
  // acceptée, marquée « à compléter », et l'administration, qui valide chaque
  // chauffeur avant publication, les demande au partenaire.
  const ancienFormulaire = exiger && !present(body.horaires) && !present(body.inclus);
  if (ancienFormulaire) champs.ficheACompleter = ["horaires", "inclus"];

  if (present(body.heuresParJournee) || exiger) {
    const h = vide(body.heuresParJournee) ? HEURES_PAR_JOURNEE_DEFAUT : entier(body.heuresParJournee, 1, 24);
    if (Number.isNaN(h)) return err("Heures comprises dans une journée : entre 1 et 24.");
    champs.heuresParJournee = h;
  }
  if (present(body.tarifHeureSup)) {
    const t = vide(body.tarifHeureSup) ? null : Number(body.tarifHeureSup);
    if (t !== null && !(t >= 0)) return err("Prix de l'heure supplémentaire invalide.");
    champs.tarifHeureSup = t;
    champs.tarifHeureSupEntered = t;
  }
  if (present(body.experienceAnnees)) {
    const a = entier(body.experienceAnnees, 0, 60);
    if (Number.isNaN(a)) return err("Années d'expérience : un nombre entre 0 et 60.");
    champs.experienceAnnees = a;
  }
  if (present(body.permisExpiration)) {
    if (vide(body.permisExpiration)) champs.permisExpiration = null;
    else {
      const d = new Date(body.permisExpiration);
      if (Number.isNaN(d.getTime())) return err("Date de fin de validité du permis invalide.");
      if (exiger && d < new Date()) return err("Votre permis est expiré : il ne peut pas servir à publier un profil chauffeur.");
      champs.permisExpiration = d;
    }
  }

  if (present(body.horaires)) {
    const h = body.horaires && typeof body.horaires === "object" ? body.horaires : {};
    const jours = Array.isArray(h.jours) ? [...new Set(h.jours.filter((j) => JOURS.includes(j)))] : [];
    const debut = vide(h.debut) ? null : String(h.debut);
    const fin = vide(h.fin) ? null : String(h.fin);
    if ((debut && !HEURE.test(debut)) || (fin && !HEURE.test(fin))) return err("Horaires : format HH:MM attendu.");
    champs.horaires = { jours: JOURS.filter((j) => jours.includes(j)), debut, fin, nuit: booleen(h.nuit) === true };
  }
  if (exiger && !ancienFormulaire && !(champs.horaires?.jours?.length)) return err("Indiquez au moins un jour de disponibilité.");

  if (present(body.villesCouvertes)) {
    const v = Array.isArray(body.villesCouvertes) ? body.villesCouvertes.map((x) => texte(x, 60)).filter(Boolean) : [];
    champs.villesCouvertes = [...new Set(v)].slice(0, 20);
  }
  if (present(body.longueDistance)) champs.longueDistance = booleen(body.longueDistance) === true;

  if (present(body.vehicule)) {
    const v = body.vehicule && typeof body.vehicule === "object" ? body.vehicule : {};
    const annee = entier(v.annee, 1980, 2100), places = entier(v.places, 1, 60), bagages = entier(v.bagages, 0, 60);
    if ([annee, places, bagages].some(Number.isNaN)) return err("Véhicule : année, places ou bagages invalides.");
    champs.vehicule = { marque: texte(v.marque, 40), modele: texte(v.modele, 40), annee, places, bagages, climatisation: booleen(v.climatisation) };
  }
  if (exiger && vehiculePersonnel) {
    const v = champs.vehicule || {};
    if (!v.marque || !v.modele || !v.places) return err("Décrivez votre véhicule : marque, modèle et nombre de places passagers.");
  }

  if (present(body.inclus)) {
    const i = body.inclus && typeof body.inclus === "object" ? body.inclus : {};
    champs.inclus = { carburant: booleen(i.carburant), peage: booleen(i.peage), parking: booleen(i.parking) };
  }
  if (exiger && !ancienFormulaire) {
    const i = champs.inclus || {};
    if ([i.carburant, i.peage, i.parking].some((x) => x === null || x === undefined)) {
      return err("Précisez ce que comprend votre prix : carburant, péage et parking (inclus ou en plus).");
    }
  }

  if (present(body.attente)) {
    const a = body.attente && typeof body.attente === "object" ? body.attente : {};
    const minutes = entier(a.gratuiteMinutes, 0, 240);
    const prix = vide(a.prixHeure) ? null : Number(a.prixHeure);
    if (Number.isNaN(minutes) || (prix !== null && !(prix >= 0))) return err("Attente : minutes gratuites (0 à 240) ou prix invalides.");
    champs.attente = { gratuiteMinutes: minutes, prixHeure: prix };
  }

  if (present(body.options)) {
    const o = Array.isArray(body.options) ? body.options.filter((x) => OPTIONS_CHAUFFEUR.includes(x)) : [];
    champs.options = [...new Set(o)];
  }

  return { error: null, champs };
}

/**
 * Incohérences de prix à signaler (jamais bloquantes : le partenaire fixe
 * librement ses prix, aucun seuil — exploitant 2026-12-06). Renvoie des
 * phrases prêtes à afficher.
 */
export function incoherencesTarifs(d = {}) {
  const alertes = [];
  const forfait = d.forfaitTransfert?.actif ? Number(d.forfaitTransfert.prix) || 0 : 0;
  for (const z of d.zonesTarifaires || []) {
    const s = Number(z?.supplement) || 0;
    if (forfait > 0 && s > forfait && /a[ée]roport/i.test(z?.nom || "") && /a[ée]roport/i.test(d.forfaitTransfert?.libelle || "")) {
      alertes.push(`Le supplément de la zone « ${z.nom} » (${s}) dépasse le prix de votre transfert aéroport (${forfait}).`);
    }
  }
  const jour = Number(d.tarif) || 0, demi = Number(d.tarifDemiJournee) || 0, heure = Number(d.tarifHeure) || 0;
  if (jour > 0 && demi > jour) alertes.push("Votre demi-journée coûte plus cher que votre journée.");
  if (jour > 0 && heure > 0 && heure > jour) alertes.push("Votre heure coûte plus cher que votre journée.");
  return alertes;
}
