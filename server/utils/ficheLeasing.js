// Fiche leasing / crédit complète (exploitant, 2026-12-13) : en plus de
// l'apport, de la mensualité, de la durée et du taux, l'offre affiche
// OBLIGATOIREMENT l'organisme financeur, les frais de dossier et, pour un
// leasing (LOA), l'option d'achat et le kilométrage annuel inclus (+ prix du
// km supplémentaire). Même principe que utils/fichePiece.js : exigée du
// formulaire actuel (ficheLeasing: 2), seulement contrôlée sinon.
//
// La demande du client porte sa situation DÉCLARÉE (profession, revenus
// mensuels nets, ancienneté) — aucun document n'est stocké chez VIT AUTO.

export const VERSION_FICHE_LEASING = 2;
export const VERSION_DEMANDE_FINANCEMENT = 2;
export const PRODUITS_FINANCEMENT = ["leasing", "credit"];
export const MENTION_RESERVE = "Sous réserve d'acceptation du dossier par l'organisme financeur.";

const vide = (v) => v === undefined || v === null || v === "";
const texte = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");

function nombre(v, { min = 0, max = Infinity, entier = false } = {}) {
  if (vide(v)) return { valeur: null };
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max || (entier && !Number.isInteger(n))) return { erreur: true };
  return { valeur: n };
}

/**
 * Normalise l'offre d'un produit (Vehicle.leasing ou Vehicle.credit).
 * @param {"leasing"|"credit"} produit
 * @returns {{ champs: object, erreurs: string[] }} — champs à fusionner dans le sous-document
 */
export function normaliserOffreFinancement(produit, brut, { exiger = false } = {}) {
  const champs = {};
  const erreurs = [];
  if (!brut || typeof brut !== "object") return { champs, erreurs };
  const nom = produit === "credit" ? "Crédit" : "Leasing";
  const verifier = (cle, opts, libelle) => {
    if (brut[cle] === undefined) return;
    const r = nombre(brut[cle], opts);
    if (r.erreur) erreurs.push(`${nom} : ${libelle}`);
    else champs[cle] = r.valeur;
  };
  verifier("fraisDossier", { min: 0 }, "frais de dossier invalides (0 s'il n'y en a pas).");
  if (brut.organisme !== undefined) champs.organisme = texte(brut.organisme, 120) || null;
  if (produit === "leasing") {
    verifier("optionAchat", { min: 0 }, "option d'achat invalide.");
    verifier("kmAnnuel", { min: 1000, max: 200000, entier: true }, "kilométrage annuel entre 1 000 et 200 000 km.");
    verifier("prixKmSup", { min: 0 }, "prix du km supplémentaire invalide.");
  }

  // Exigé seulement pour une offre ACTIVÉE du formulaire actuel.
  if (exiger && brut.disponible === true) {
    const v = (k) => (k in champs ? champs[k] : brut[k]);
    if (!(Number(brut.mensualite) > 0)) erreurs.push(`${nom} : indiquez la mensualité.`);
    if (!(Number(brut.duree) > 0)) erreurs.push(`${nom} : indiquez la durée.`);
    if (vide(v("fraisDossier"))) erreurs.push(`${nom} : indiquez les frais de dossier (0 s'il n'y en a pas).`);
    if (!v("organisme") || String(v("organisme")).length < 2) erreurs.push(`${nom} : nommez l'organisme financeur (banque ou société de financement).`);
    if (produit === "leasing") {
      if (vide(v("optionAchat"))) erreurs.push("Leasing : indiquez le montant de l'option d'achat en fin de contrat.");
      if (vide(v("kmAnnuel"))) erreurs.push("Leasing : indiquez le kilométrage annuel inclus.");
      if (vide(v("prixKmSup"))) erreurs.push("Leasing : indiquez le prix du kilomètre supplémentaire.");
    }
  }
  return { champs, erreurs };
}

/** Conditions figées sur la demande : TOUJOURS celles de l'annonce, jamais celles du client. */
export function conditionsDeLAnnonce(vehicle, produit) {
  const o = vehicle?.[produit] || {};
  const apportInitial = Number(o.apportInitial) || 0;
  const mensualite = Number(o.mensualite) || 0;
  const duree = Number(o.duree) || 36;
  return {
    financingType: produit,
    apportInitial, mensualite, duree,
    tauxInteret: Number(o.tauxInteret) || 0,
    totalLeasing: apportInitial + mensualite * duree,
    fraisDossier: o.fraisDossier ?? null,
    organisme: o.organisme || null,
    optionAchat: produit === "leasing" ? (o.optionAchat ?? null) : null,
    kmAnnuel: produit === "leasing" ? (o.kmAnnuel ?? null) : null,
    prixKmSup: produit === "leasing" ? (o.prixKmSup ?? null) : null,
  };
}

export const ANCIENNETES = ["moins_1_an", "1_3_ans", "plus_3_ans"];
export const LIBELLES_ANCIENNETE = { moins_1_an: "moins d'un an", "1_3_ans": "de 1 à 3 ans", plus_3_ans: "plus de 3 ans" };

/** Situation déclarée du client (aucun document). */
export function normaliserSituation(brut, { exiger = false } = {}) {
  const erreurs = [];
  const s = brut && typeof brut === "object" ? brut : {};
  const profession = texte(s.profession, 80);
  const r = nombre(s.revenusMensuels, { min: 0 });
  const anciennete = ANCIENNETES.includes(s.anciennete) ? s.anciennete : null;
  if (r.erreur) erreurs.push("Revenus mensuels nets invalides.");
  if (exiger) {
    if (profession.length < 2) erreurs.push("Indiquez votre profession.");
    if (!(r.valeur > 0)) erreurs.push("Indiquez vos revenus mensuels nets.");
    if (!anciennete) erreurs.push("Indiquez votre ancienneté dans cet emploi.");
  }
  return { situation: { profession: profession || null, revenusMensuels: r.valeur ?? null, anciennete }, erreurs };
}

/** Lignes « Bon à savoir » de l'offre (montants formatés par l'appelant). */
export function resumeOffreFinancement(o, produit, montant = (x) => String(x)) {
  if (!o) return [];
  const l = [];
  if (o.organisme) l.push(`Organisme financeur : ${o.organisme}`);
  if (o.fraisDossier === 0) l.push("Sans frais de dossier");
  else if (o.fraisDossier > 0) l.push(`Frais de dossier : ${montant(o.fraisDossier)}`);
  if (produit === "leasing") {
    if (o.optionAchat != null) l.push(`Option d'achat en fin de contrat : ${montant(o.optionAchat)}`);
    if (o.kmAnnuel) l.push(`Kilométrage inclus : ${o.kmAnnuel.toLocaleString("fr-FR")} km par an${o.prixKmSup != null ? ` (km supplémentaire : ${montant(o.prixKmSup)})` : ""}`);
  }
  if (l.length) l.push(MENTION_RESERVE);
  return l;
}
