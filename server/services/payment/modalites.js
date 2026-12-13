// Modalités de paiement (paiement, lot 2 — décision Q2 de l'exploitant,
// 2026-11-28).
//
// Le partenaire choisit, par service : paiement intégral ou acompte (en %),
// le moment du solde, des conditions particulières et une politique
// d'annulation parmi les modèles de VIT AUTO. Aucune limite d'acompte n'est
// fixée par VIT AUTO (exploitant, 2026-12-05 : « à la décision des
// partenaires ») : seul l'interrupteur général `acomptesAutorises` compte, et
// le choix n'est vérifié que pour sa cohérence (1 à 99 %, moment connu).
//
// Le choix est recopié sur la réservation à sa création (figerModalites) :
// c'est ce que le client voit et accepte, et rien ne le recalcule ensuite.
import { ECHEANCES_SOLDE } from "../../models/PricingConfig.js";
import PartnerBusiness from "../../models/PartnerBusiness.js";
import { getConfig } from "../pricingEngine.js";
import { arrondirLocal } from "../../utils/montantLocal.js";

export const SERVICES_MODALITES = ["location", "chauffeur", "activite", "piece"];

const politiqueDe = (config, code) =>
  (config?.politiquesAnnulation?.modeles || []).find((m) => m.code === code && m.actif !== false) || null;

// ── Règle d'annulation COMMUNE du chauffeur (exploitant, 2026-12-12) ───────
// Une seule règle VIT AUTO pour tous les chauffeurs : le partenaire ne choisit
// pas. L'administrateur général la règle en définissant le modèle de code
// `commune_chauffeur` (Paiement → politiques d'annulation) ; tant qu'il
// n'existe pas, cette valeur par défaut s'applique.
export const CODE_POLITIQUE_COMMUNE_CHAUFFEUR = "commune_chauffeur";
export const POLITIQUE_COMMUNE_CHAUFFEUR = Object.freeze({
  code: CODE_POLITIQUE_COMMUNE_CHAUFFEUR,
  libelle: "gratuite jusqu'à 24 h avant la prise en charge, 50 % remboursés entre 24 h et 2 h avant, aucun remboursement à moins de 2 h ou si le client est absent",
  description: "Règle commune à tous les chauffeurs VIT AUTO.",
  client: [{ heuresAvantDebutMin: 24, remboursementPct: 100 }, { heuresAvantDebutMin: 2, remboursementPct: 50 }, { heuresAvantDebutMin: 0, remboursementPct: 0 }],
  partenaire: 100, vitauto: 100, indisponibilite: 100, prestationCommencee: 0, soldeImpaye: 0,
  fraisServiceRemboursables: null, actif: true,
});
/** Politique commune du chauffeur : celle définie par l'admin, sinon la valeur par défaut. */
export const politiqueCommuneChauffeur = (config) =>
  politiqueDe(config, CODE_POLITIQUE_COMMUNE_CHAUFFEUR) || POLITIQUE_COMMUNE_CHAUFFEUR;

// ── Règle d'annulation COMMUNE de la location, PAR DÉFAUT (2026-12-12) ────
// S'applique quand le loueur n'a choisi aucun modèle (ou un modèle retiré) ;
// il peut toujours en prendre un autre parmi ceux de l'admin. Réglable par
// l'administrateur général via le modèle de code `commune_location`.
export const CODE_POLITIQUE_COMMUNE_LOCATION = "commune_location";
export const POLITIQUE_COMMUNE_LOCATION = Object.freeze({
  code: CODE_POLITIQUE_COMMUNE_LOCATION,
  libelle: "gratuite jusqu'à 48 h avant le début de la location, 50 % remboursés entre 48 h et 24 h avant, aucun remboursement à moins de 24 h ou si le véhicule n'est pas retiré",
  description: "Règle commune VIT AUTO, appliquée quand le loueur n'en a pas choisi d'autre.",
  client: [{ heuresAvantDebutMin: 48, remboursementPct: 100 }, { heuresAvantDebutMin: 24, remboursementPct: 50 }, { heuresAvantDebutMin: 0, remboursementPct: 0 }],
  partenaire: 100, vitauto: 100, indisponibilite: 100, prestationCommencee: 0, soldeImpaye: 0,
  fraisServiceRemboursables: null, actif: true,
});
/** Politique commune de la location : celle définie par l'admin, sinon la valeur par défaut. */
export const politiqueCommuneLocation = (config) =>
  politiqueDe(config, CODE_POLITIQUE_COMMUNE_LOCATION) || POLITIQUE_COMMUNE_LOCATION;

// ── Règle d'annulation COMMUNE des loisirs, PAR DÉFAUT (2026-12-12) ───────
// Même principe que la location : le partenaire peut choisir un autre modèle
// de l'admin. Sortie annulée par le partenaire (météo comprise) : report ou
// remboursement intégral (indisponibilite: 100). Modèle `commune_activite`.
export const CODE_POLITIQUE_COMMUNE_ACTIVITE = "commune_activite";
export const POLITIQUE_COMMUNE_ACTIVITE = Object.freeze({
  code: CODE_POLITIQUE_COMMUNE_ACTIVITE,
  libelle: "gratuite jusqu'à 48 h avant la sortie, 50 % remboursés entre 48 h et 24 h avant, aucun remboursement à moins de 24 h ou en cas d'absence ; sortie annulée par le partenaire (météo comprise) : report ou remboursement intégral",
  description: "Règle commune VIT AUTO, appliquée quand le partenaire n'en a pas choisi d'autre.",
  client: [{ heuresAvantDebutMin: 48, remboursementPct: 100 }, { heuresAvantDebutMin: 24, remboursementPct: 50 }, { heuresAvantDebutMin: 0, remboursementPct: 0 }],
  partenaire: 100, vitauto: 100, indisponibilite: 100, prestationCommencee: 0, soldeImpaye: 0,
  fraisServiceRemboursables: null, actif: true,
});
/** Politique commune des loisirs : celle définie par l'admin, sinon la valeur par défaut. */
export const politiqueCommuneActivite = (config) =>
  politiqueDe(config, CODE_POLITIQUE_COMMUNE_ACTIVITE) || POLITIQUE_COMMUNE_ACTIVITE;

// ── Règle d'annulation COMMUNE des pièces, PAR DÉFAUT (2026-12-13) ────────
// Une pièce n'a pas de date de début : la règle dépend de l'expédition.
// Gratuite tant que la pièce n'est pas expédiée (`avantExpedition`) ; pour une
// pièce importée déjà commandée chez le fournisseur (statut « preparing »),
// l'acompte reste au vendeur (`acompteImportConserve`). Après l'expédition,
// seule la politique de retour du vendeur (fiche pièce) s'applique. Le vendeur
// peut choisir un autre modèle de l'admin ; réglable via `commune_piece`.
export const CODE_POLITIQUE_COMMUNE_PIECE = "commune_piece";
export const POLITIQUE_COMMUNE_PIECE = Object.freeze({
  code: CODE_POLITIQUE_COMMUNE_PIECE,
  libelle: "gratuite tant que la pièce n'est pas expédiée ; pièce importée déjà commandée chez le fournisseur : l'acompte reste au vendeur ; après l'expédition, seule la politique de retour du vendeur s'applique",
  description: "Règle commune VIT AUTO, appliquée quand le vendeur n'en a pas choisi d'autre.",
  client: [],
  avantExpedition: 100, acompteImportConserve: true,
  partenaire: 100, vitauto: 100, indisponibilite: 100, prestationCommencee: 0, soldeImpaye: 0,
  fraisServiceRemboursables: null, actif: true,
});
/** Politique commune des pièces : celle définie par l'admin, sinon la valeur par défaut. */
export const politiqueCommunePiece = (config) =>
  politiqueDe(config, CODE_POLITIQUE_COMMUNE_PIECE) || POLITIQUE_COMMUNE_PIECE;

/** Politique d'annulation qui s'appliquera à une réservation de ce type. */
export function politiqueApplicable(type, business, config) {
  if (type === "chauffeur") return politiqueCommuneChauffeur(config);
  const code = business?.modalitesPaiement?.[type]?.politiqueAnnulation;
  const choisie = code ? politiqueDe(config, code) : null;
  if (choisie) return choisie;
  if (type === "location") return politiqueCommuneLocation(config);
  if (type === "activite") return politiqueCommuneActivite(config);
  if (type === "piece") return politiqueCommunePiece(config);
  return null;
}

/**
 * Vérifie la cohérence d'un choix de partenaire (aucune limite de VIT AUTO).
 * @returns {{ choix?: object, erreurs: string[] }} choix normalisé si aucune erreur
 */
export function validerChoix(service, brut, config) {
  const erreurs = [];
  if (!SERVICES_MODALITES.includes(service)) return { erreurs: ["Service inconnu."] };
  if (brut == null) return { choix: null, erreurs };
  const mode = brut.mode === "acompte" ? "acompte" : "integral";
  const choix = { mode, acomptePct: null, echeanceSolde: null, joursAvantDebut: null, conditionsParticulieres: null, politiqueAnnulation: null };

  if (mode === "acompte") {
    if (config?.modalitesPaiement?.acomptesAutorises !== true) {
      erreurs.push("VIT AUTO n'a pas encore ouvert les acomptes : seul le paiement intégral est possible.");
    } else {
      // 100 % serait un paiement intégral : l'acompte va de 1 à 99 %.
      const pct = Number(brut.acomptePct);
      if (!Number.isFinite(pct) || pct < 1 || pct > 99) {
        erreurs.push("L'acompte doit être un pourcentage entre 1 et 99 (100 % = paiement intégral).");
      }
      if (!ECHEANCES_SOLDE.includes(brut.echeanceSolde)) {
        erreurs.push("Indiquez le moment du solde.");
      }
      choix.acomptePct = pct;
      choix.echeanceSolde = brut.echeanceSolde;
      if (brut.echeanceSolde === "avant_debut") {
        const j = Number(brut.joursAvantDebut);
        if (!Number.isInteger(j) || j < 0) {
          erreurs.push("Indiquez le nombre de jours avant le début (nombre entier).");
        }
        choix.joursAvantDebut = j;
      }
    }
  }
  if (brut.conditionsParticulieres != null) {
    const t = String(brut.conditionsParticulieres).trim();
    if (t.length > 500) erreurs.push("Conditions particulières : 500 caractères au plus.");
    choix.conditionsParticulieres = t ? t.slice(0, 500) : null;
  }
  // Chauffeur : règle commune, aucun choix du partenaire (2026-12-12).
  if (brut.politiqueAnnulation && service !== "chauffeur") {
    if (!politiqueDe(config, brut.politiqueAnnulation)) erreurs.push("Politique d'annulation inconnue ou retirée par VIT AUTO.");
    choix.politiqueAnnulation = String(brut.politiqueAnnulation);
  }
  return erreurs.length ? { erreurs } : { choix, erreurs };
}

/**
 * Modalités figées pour une nouvelle réservation.
 * Sources, par ordre : choix du partenaire pour ce service (revalidé — des
 * acomptes fermés depuis par VIT AUTO le rendent caduc), puis, pour une pièce
 * importée, l'acompte déjà fixé sur l'annonce
 * (SparePart.importInfo.depositPercent). Sinon : paiement intégral.
 */
export function figerModalites({ type, business, montantTotal, piece, config, devise = "USD" }) {
  if (!SERVICES_MODALITES.includes(type)) return undefined;
  const base = { mode: "integral", acomptePct: null, acompteMontant: null, echeanceSolde: null, joursAvantDebut: null, conditionsParticulieres: null, source: "defaut", figeLe: new Date(), politiqueAnnulation: null };

  const brutPartenaire = business?.modalitesPaiement?.[type] || null;
  const { choix } = validerChoix(type, brutPartenaire, config);
  let resultat = { ...base };
  if (choix) {
    resultat = { ...resultat, ...choix, source: "partenaire", politiqueAnnulation: null };
  } else if (brutPartenaire) {
    // Acompte devenu impossible (acomptes fermés) : on n'applique que ce qui reste valide.
    const sansAcompte = validerChoix(type, { ...brutPartenaire, mode: "integral" }, config).choix;
    if (sansAcompte) resultat = { ...resultat, ...sansAcompte, source: "partenaire", politiqueAnnulation: null };
  }

  if (resultat.mode !== "acompte" && type === "piece" && Number(piece?.depositPercent) > 0) {
    const ok = validerChoix("piece", { mode: "acompte", acomptePct: Number(piece.depositPercent), echeanceSolde: "avant_debut", joursAvantDebut: 0 }, config).choix;
    if (ok) resultat = { ...resultat, ...ok, conditionsParticulieres: resultat.conditionsParticulieres, source: "annonce", politiqueAnnulation: null };
  }

  if (resultat.mode === "acompte" && montantTotal != null) {
    // Montant dans la devise de la réservation (lot 3b-2), arrondi à son
    // unité ; aucun plancher (exploitant, 2026-12-05).
    const d = String(devise || "USD").toUpperCase();
    const brut = arrondirLocal(montantTotal * resultat.acomptePct / 100, d);
    resultat.acompteMontant = Math.min(brut, arrondirLocal(montantTotal, d));
  }

  // Politique d'annulation : copiée EN ENTIER (pas une référence).
  const pol = politiqueApplicable(type, business, config);
  resultat.politiqueAnnulation = pol ? JSON.parse(JSON.stringify(pol)) : null;
  return resultat;
}

/** Texte des modalités, tel que présenté au client avant confirmation. */
export function resumeModalites(m, { devise = "USD", montant = (x) => `${x} ${devise}` } = {}) {
  const lignes = [];
  if (!m || m.mode !== "acompte") lignes.push("Paiement intégral.");
  else lignes.push(phraseAcompte(m, montant));
  if (m?.conditionsParticulieres) lignes.push(`Conditions particulières : ${m.conditionsParticulieres}`);
  if (m?.politiqueAnnulation?.libelle) lignes.push(`Annulation : ${m.politiqueAnnulation.libelle}.`);
  return lignes;
}

function phraseAcompte(m, montant) {
  const echeance = {
    avant_debut: m.joursAvantDebut ? `au plus tard ${m.joursAvantDebut} jour(s) avant le début` : "avant le début",
    au_debut: "au début de la prestation",
    a_la_fin: "à la fin de la prestation",
  }[m.echeanceSolde] || "selon les conditions du partenaire";
  return `Acompte de ${m.acomptePct} %${m.acompteMontant != null ? ` (${montant(m.acompteMontant)})` : ""} à la réservation ; solde ${echeance}.`;
}

/**
 * Aperçu, AVANT la réservation, des modalités qui seront figées (montant de
 * l'acompte calculé à la création, sur le total réel) — même logique que
 * modalitesPourReservation, pour que le client voie ce qu'il acceptera.
 */
export async function apercuModalites({ type, annonce, ownerId }) {
  const m = await modalitesPourReservation({ type, annonce, ownerId, montantTotal: null });
  // Rien de configuré par le partenaire : rien à annoncer de plus.
  if (!m || (m.source === "defaut" && !m.politiqueAnnulation && !m.conditionsParticulieres)) return null;
  return resumeModalites(m);
}

/**
 * Modalités à figer sur une réservation en cours de création : entité de
 * l'annonce (Vehicle.business…), sinon entité par défaut du partenaire.
 * Jamais bloquant : en cas d'erreur, paiement intégral.
 */
export async function modalitesPourReservation({ type, annonce, ownerId, montantTotal, piece, devise = "USD" }) {
  if (!SERVICES_MODALITES.includes(type)) return undefined;
  try {
    const businessId = annonce?.business?._id || annonce?.business || null;
    const business = businessId
      ? await PartnerBusiness.findById(businessId).select("modalitesPaiement").lean()
      : (ownerId ? await PartnerBusiness.findOne({ owner: ownerId }).sort({ isDefault: -1, createdAt: 1 }).select("modalitesPaiement").lean() : null);
    return figerModalites({ type, business, montantTotal, piece, config: await getConfig(), devise });
  } catch {
    return { mode: "integral", source: "defaut", figeLe: new Date() };
  }
}

export { ECHEANCES_SOLDE };
