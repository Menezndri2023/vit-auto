// Fiche vente complète (exploitant, 2026-12-12) : statut administratif,
// historique, technique, commercial OBLIGATOIRES et affichés à l'acheteur ;
// kilométrage obligatoire sauf véhicule neuf ; créneaux d'essai du vendeur.
// Même principe que utils/ficheLocation.js et utils/ficheChauffeur.js.
//
// `exiger` : le formulaire actuel envoie `ficheVente: 2` et doit tout
// renseigner. Une application mobile déjà installée (ancien format) continue
// de publier : ses valeurs sont seulement contrôlées si elles sont présentes.

import { ligne, textes } from "./bonASavoir.js";

export const STATUTS_ADMINISTRATIFS = Object.freeze({
  dedouane: "Dédouané et immatriculé dans le pays",
  ww: "Immatriculation temporaire ou étrangère (WW)",
  a_dedouaner: "À dédouaner",
});
export const JOURS_ESSAI = ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"];
export const LIBELLES_JOURS = { lun: "lundi", mar: "mardi", mer: "mercredi", jeu: "jeudi", ven: "vendredi", sam: "samedi", dim: "dimanche" };
export const CRENEAUX_ESSAI_DEFAUT = Object.freeze({ jours: ["lun", "mar", "mer", "jeu", "ven", "sam"], debut: "09:00", fin: "18:00" });
export const VERSION_FICHE_VENTE = 2;
// Champs FACULTATIFS ajoutés le 22/12/2026 (exploitant) : numéro de châssis,
// 1re mise en circulation, équipements — affichés à l'acheteur s'ils sont donnés.
export const EQUIPEMENTS_VENTE = Object.freeze({
  gps: "GPS / navigation", camera_recul: "Caméra de recul", radar_recul: "Radar de recul",
  bluetooth: "Bluetooth / CarPlay", regulateur: "Régulateur de vitesse", toit_ouvrant: "Toit ouvrant",
  sieges_cuir: "Sièges en cuir", jantes_alliage: "Jantes en alliage", demarrage_sans_cle: "Démarrage sans clé",
  ecran_tactile: "Écran tactile",
});
// VIN : 17 caractères, lettres et chiffres sans I, O ni Q (ISO 3779).
export const RE_VIN = /^[A-HJ-NPR-Z0-9]{17}$/;

const vide = (v) => v === undefined || v === null || v === "";
const booleen = (v) => (v === true || v === "true" ? true : v === false || v === "false" ? false : null);
const entier = (v, min, max) => {
  if (vide(v)) return null;
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= min && n <= max ? n : NaN;
};
const heure = (h) => (typeof h === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(h) ? h : null);

/**
 * @returns {{ champs: object, erreurs: string[] }}
 */
export function normaliserFicheVente(body = {}, { exiger = false, etat } = {}) {
  const champs = {};
  const erreurs = [];
  const present = (k) => body[k] !== undefined;
  // En modification, l'état peut ne pas être renvoyé : celui de l'annonce compte.
  const neuf = (body.etat ?? etat) === "Neuf";

  // ── Statut administratif ──
  if (present("statutAdministratif")) {
    if (vide(body.statutAdministratif)) champs.statutAdministratif = null;
    else if (STATUTS_ADMINISTRATIFS[body.statutAdministratif]) champs.statutAdministratif = body.statutAdministratif;
    else erreurs.push("Statut administratif inconnu.");
  }
  for (const k of ["carteGriseAuNom", "carnetEntretien", "accidentDeclare", "visiteTechniqueValide", "prixNegociable", "repriseAcceptee"]) {
    if (present(k)) champs[k] = booleen(body[k]);
  }
  if (exiger) {
    if (!STATUTS_ADMINISTRATIFS[champs.statutAdministratif]) erreurs.push("Précisez le statut administratif du véhicule (dédouané, WW ou à dédouaner).");
    if (champs.carteGriseAuNom == null) erreurs.push("Précisez si la carte grise est à votre nom.");
  }

  // ── Historique ──
  if (present("nombreProprietaires")) {
    const n = entier(body.nombreProprietaires, 0, 20);
    if (Number.isNaN(n)) erreurs.push("Nombre de propriétaires : entre 0 (neuf) et 20.");
    else champs.nombreProprietaires = n;
  }
  if (exiger) {
    if (champs.nombreProprietaires == null && !neuf) erreurs.push("Indiquez le nombre de propriétaires précédents (1 = première main).");
    if (champs.carnetEntretien == null) erreurs.push("Précisez si le carnet d'entretien est disponible.");
    if (champs.accidentDeclare == null) erreurs.push("Précisez si le véhicule a eu un accident déclaré.");
  }

  // ── Technique ──
  if (present("puissanceFiscale")) {
    const cv = entier(body.puissanceFiscale, 1, 100);
    if (Number.isNaN(cv)) erreurs.push("Puissance fiscale : entre 1 et 100 CV.");
    else champs.puissanceFiscale = cv;
  }
  if (present("visiteTechniqueDate")) {
    if (vide(body.visiteTechniqueDate)) champs.visiteTechniqueDate = null;
    else {
      const d = new Date(body.visiteTechniqueDate);
      if (Number.isNaN(d.getTime())) erreurs.push("Date de visite technique invalide.");
      else champs.visiteTechniqueDate = d;
    }
  }
  if (present("kilometrage") && !vide(body.kilometrage)) {
    const km = entier(body.kilometrage, 0, 2_000_000);
    if (Number.isNaN(km)) erreurs.push("Kilométrage : un nombre entre 0 et 2 000 000 km.");
  }
  if (exiger) {
    if (champs.puissanceFiscale == null) erreurs.push("Indiquez la puissance fiscale (CV).");
    if (champs.visiteTechniqueValide == null && !neuf) erreurs.push("Précisez si la visite technique est valide.");
    if (!neuf && vide(body.kilometrage)) erreurs.push("Indiquez le kilométrage (obligatoire pour un véhicule d'occasion).");
  }

  // ── Facultatifs : châssis, mise en circulation, équipements ──
  if (present("vin")) {
    const vin = String(body.vin ?? "").toUpperCase().replace(/[\s-]/g, "");
    if (!vin) champs.vin = null;
    else if (!RE_VIN.test(vin)) erreurs.push("Numéro de châssis (VIN) : 17 lettres et chiffres, sans I, O ni Q.");
    else champs.vin = vin;
  }
  if (present("miseEnCirculation")) {
    const m = String(body.miseEnCirculation ?? "").match(/^(\d{4})-(0[1-9]|1[0-2])$/);
    const maintenant = new Date();
    const moisCourant = `${maintenant.getUTCFullYear()}-${String(maintenant.getUTCMonth() + 1).padStart(2, "0")}`;
    if (vide(body.miseEnCirculation)) champs.miseEnCirculation = null;
    else if (!m || Number(m[1]) < 1950 || m[0] > moisCourant) erreurs.push("1re mise en circulation : un mois passé (AAAA-MM).");
    else champs.miseEnCirculation = m[0];
  }
  if (present("equipements")) {
    champs.equipements = Array.isArray(body.equipements)
      ? [...new Set(body.equipements.filter((e) => Object.hasOwn(EQUIPEMENTS_VENTE, e)))]
      : [];
  }

  // ── Commercial ──
  if (present("garantieMois")) {
    const g = entier(body.garantieMois, 0, 120);
    if (Number.isNaN(g)) erreurs.push("Garantie : entre 0 (aucune) et 120 mois.");
    else champs.garantieMois = g;
  }
  if (exiger) {
    if (champs.prixNegociable == null) erreurs.push("Précisez si le prix est négociable.");
    if (champs.repriseAcceptee == null) erreurs.push("Précisez si vous acceptez la reprise de l'ancien véhicule.");
    if (champs.garantieMois == null) erreurs.push("Indiquez la garantie (0 si aucune).");
  }

  // ── Créneaux d'essai du vendeur ──
  if (present("essaiCreneaux") && body.essaiCreneaux && typeof body.essaiCreneaux === "object") {
    const c = body.essaiCreneaux;
    const jours = Array.isArray(c.jours) ? [...new Set(c.jours.filter((j) => JOURS_ESSAI.includes(j)))] : [];
    const debut = heure(c.debut) || CRENEAUX_ESSAI_DEFAUT.debut;
    const fin = heure(c.fin) || CRENEAUX_ESSAI_DEFAUT.fin;
    if (!jours.length) erreurs.push("Créneaux d'essai : cochez au moins un jour.");
    else if (debut >= fin) erreurs.push("Créneaux d'essai : l'heure de fin doit suivre l'heure de début.");
    else champs.essaiCreneaux = { jours, debut, fin };
  }

  return { champs, erreurs };
}

/** Jour (lun…dim) d'une date AAAA-MM-JJ, sans décalage de fuseau. */
export function jourDeDate(dateISO) {
  const [a, m, j] = String(dateISO).slice(0, 10).split("-").map(Number);
  if (!a || !m || !j) return null;
  return JOURS_ESSAI[(new Date(Date.UTC(a, m - 1, j)).getUTCDay() + 6) % 7];
}

// Plages des créneaux proposés à l'acheteur (TestDriveRequestModal).
export const PLAGES_CRENEAUX = { morning: ["08:00", "12:00"], afternoon: ["12:00", "18:00"], evening: ["18:00", "21:00"] };

/**
 * Le créneau demandé tombe-t-il dans les créneaux du vendeur ?
 * @returns {string|null} message d'erreur lisible, ou null si c'est possible
 *   (ou si l'annonce n'a pas de créneaux — ancienne annonce).
 */
export function controleCreneauEssai(creneaux, { date, slot, customSlot } = {}) {
  if (!creneaux?.jours?.length || !date) return null;
  const jour = jourDeDate(date);
  if (jour && !creneaux.jours.includes(jour)) {
    return `Le vendeur ne reçoit pas le ${LIBELLES_JOURS[jour]} : choisissez ${creneaux.jours.map((j) => LIBELLES_JOURS[j]).join(", ")}.`;
  }
  const plage = PLAGES_CRENEAUX[slot];
  if (plage && !(plage[0] < creneaux.fin && plage[1] > creneaux.debut)) {
    return `Le vendeur reçoit de ${creneaux.debut} à ${creneaux.fin} : choisissez un autre moment de la journée.`;
  }
  if (slot === "custom") {
    const h = String(customSlot || "").match(/([01]?\d|2[0-3])[:h]([0-5]\d)?/);
    if (h) {
      const hh = `${h[1].padStart(2, "0")}:${h[2] || "00"}`;
      if (hh < creneaux.debut || hh >= creneaux.fin) return `Le vendeur reçoit de ${creneaux.debut} à ${creneaux.fin}.`;
    }
  }
  return null;
}

/** Lignes « Bon à savoir » de la fiche vente (texte français + code traduisible). */
export function lignesFicheVente(v) {
  if (!v) return [];
  const l = [];
  const simple = (c, fr) => l.push(ligne(c, null, fr));
  if (STATUTS_ADMINISTRATIFS[v.statutAdministratif]) simple(`vente.statut.${v.statutAdministratif}`, STATUTS_ADMINISTRATIFS[v.statutAdministratif]);
  if (v.carteGriseAuNom === true) simple("vente.cgNom", "Carte grise au nom du vendeur");
  else if (v.carteGriseAuNom === false) simple("vente.cgPasNom", "Carte grise pas au nom du vendeur");
  if (v.nombreProprietaires === 1) simple("vente.premiereMain", "Première main");
  else if (v.nombreProprietaires > 1) l.push(ligne("vente.proprietaires", { n: v.nombreProprietaires }, `${v.nombreProprietaires} propriétaires précédents`));
  if (v.carnetEntretien === true) simple("vente.carnet", "Carnet d'entretien disponible");
  else if (v.carnetEntretien === false) simple("vente.sansCarnet", "Sans carnet d'entretien");
  if (v.accidentDeclare === true) simple("vente.accident", "Accident déclaré");
  else if (v.accidentDeclare === false) simple("vente.sansAccident", "Aucun accident déclaré");
  if (v.puissanceFiscale) l.push(ligne("vente.cv", { n: v.puissanceFiscale }, `Puissance fiscale : ${v.puissanceFiscale} CV`));
  if (/^\d{4}-\d{2}$/.test(v.miseEnCirculation || "")) {
    const [a, m] = v.miseEnCirculation.split("-");
    l.push(ligne("vente.mec", { date: `${m}/${a}` }, `1re mise en circulation : ${m}/${a}`));
  }
  if (v.vin) l.push(ligne("vente.vin", { vin: v.vin }, `Numéro de châssis (VIN) : ${v.vin}`));
  const cEquip = (v.equipements || []).filter((e) => EQUIPEMENTS_VENTE[e]);
  if (cEquip.length) l.push(ligne("vente.equip", { equip: cEquip }, `Équipements : ${cEquip.map((e) => EQUIPEMENTS_VENTE[e]).join(", ")}`));
  if (v.visiteTechniqueValide === true) {
    // Date du jour seule, enregistrée à minuit UTC : affichée en UTC, sinon
    // un fuseau en retard sur UTC montre la veille (simulation du 2026-12-12).
    const d = v.visiteTechniqueDate ? new Date(v.visiteTechniqueDate) : null;
    const ok = d && !Number.isNaN(d.getTime());
    l.push(ok
      ? ligne("vente.visiteJusqu", { date: d.toISOString().slice(0, 10) }, `Visite technique valide jusqu'au ${d.toLocaleDateString("fr-FR", { timeZone: "UTC" })}`)
      : ligne("vente.visite", null, "Visite technique valide"));
  } else if (v.visiteTechniqueValide === false) simple("vente.visiteARefaire", "Visite technique à refaire");
  if (v.prixNegociable === true) simple("vente.negociable", "Prix négociable");
  else if (v.prixNegociable === false) simple("vente.ferme", "Prix ferme");
  if (v.repriseAcceptee === true) simple("vente.reprise", "Reprise de votre véhicule possible");
  if (v.garantieMois > 0) l.push(ligne("vente.garantie", { n: v.garantieMois }, `Garantie ${v.garantieMois} mois`));
  else if (v.garantieMois === 0) simple("vente.sansGarantie", "Sans garantie");
  if (v.essaiCreneaux?.jours?.length) {
    const { jours, debut, fin } = v.essaiCreneaux;
    l.push(ligne("vente.essais", { jours, debut, fin }, `Essais : ${jours.map((j) => LIBELLES_JOURS[j]).join(", ")}, de ${debut} à ${fin}`));
  }
  return l;
}

/** Lignes « Bon à savoir » de la fiche vente, mêmes libellés partout. */
export const resumeFicheVente = (v) => textes(lignesFicheVente(v));
