// Modalités de paiement (paiement, lot 2 — décision Q2 de l'exploitant,
// 2026-11-28).
//
// Le partenaire choisit, par service : paiement intégral ou acompte (en %),
// le moment du solde, des conditions particulières et une politique
// d'annulation parmi les modèles de VIT AUTO. VIT AUTO fixe les bornes
// (PricingConfig.modalitesPaiement). Tant qu'une borne n'est pas fixée,
// l'acompte est refusé : on ne devine aucune valeur.
//
// Le choix est recopié sur la réservation à sa création (figerModalites) :
// c'est ce que le client voit et accepte, et rien ne le recalcule ensuite.
import { ECHEANCES_SOLDE } from "../../models/PricingConfig.js";
import PartnerBusiness from "../../models/PartnerBusiness.js";
import { getConfig } from "../pricingEngine.js";
import { arrondirLocal } from "../../utils/montantLocal.js";

export const SERVICES_MODALITES = ["location", "chauffeur", "activite", "piece"];

const bornesDe = (config, service) => config?.modalitesPaiement?.parService?.[service] || {};
const politiqueDe = (config, code) =>
  (config?.politiquesAnnulation?.modeles || []).find((m) => m.code === code && m.actif !== false) || null;

/**
 * Vérifie un choix de partenaire contre les bornes de VIT AUTO.
 * @returns {{ choix?: object, erreurs: string[] }} choix normalisé si aucune erreur
 */
export function validerChoix(service, brut, config) {
  const erreurs = [];
  if (!SERVICES_MODALITES.includes(service)) return { erreurs: ["Service inconnu."] };
  if (brut == null) return { choix: null, erreurs };
  const b = bornesDe(config, service);
  const mode = brut.mode === "acompte" ? "acompte" : "integral";
  const choix = { mode, acomptePct: null, echeanceSolde: null, joursAvantDebut: null, conditionsParticulieres: null, politiqueAnnulation: null };

  if (mode === "acompte") {
    if (config?.modalitesPaiement?.acomptesAutorises !== true) {
      erreurs.push("VIT AUTO n'a pas encore ouvert les acomptes : seul le paiement intégral est possible.");
    } else if (b.acompteMinPct == null || b.acompteMaxPct == null || !Array.isArray(b.echeancesSolde) || !b.echeancesSolde.length) {
      erreurs.push("Les limites d'acompte de ce service ne sont pas encore fixées par VIT AUTO.");
    } else {
      const pct = Number(brut.acomptePct);
      if (!Number.isFinite(pct) || pct < b.acompteMinPct || pct > b.acompteMaxPct) {
        erreurs.push(`L'acompte doit être compris entre ${b.acompteMinPct} % et ${b.acompteMaxPct} %.`);
      }
      if (!b.echeancesSolde.includes(brut.echeanceSolde)) {
        erreurs.push(`Moment du solde non autorisé (autorisés : ${b.echeancesSolde.join(", ")}).`);
      }
      choix.acomptePct = pct;
      choix.echeanceSolde = brut.echeanceSolde;
      if (brut.echeanceSolde === "avant_debut") {
        const j = Number(brut.joursAvantDebut);
        if (!Number.isInteger(j) || j < 0 || (b.joursAvantDebutMax != null && j > b.joursAvantDebutMax)) {
          erreurs.push(`Indiquez le nombre de jours avant le début${b.joursAvantDebutMax != null ? ` (au plus ${b.joursAvantDebutMax})` : ""}.`);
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
  if (brut.politiqueAnnulation) {
    if (!politiqueDe(config, brut.politiqueAnnulation)) erreurs.push("Politique d'annulation inconnue ou retirée par VIT AUTO.");
    choix.politiqueAnnulation = String(brut.politiqueAnnulation);
  }
  return erreurs.length ? { erreurs } : { choix, erreurs };
}

/**
 * Modalités figées pour une nouvelle réservation.
 * Sources, par ordre : choix du partenaire pour ce service (revalidé contre
 * les bornes du jour — une borne resserrée depuis le choix le rend caduc),
 * puis, pour une pièce importée, l'acompte déjà fixé sur l'annonce
 * (SparePart.importInfo.depositPercent) s'il respecte les bornes. Sinon :
 * paiement intégral.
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
    // Choix devenu hors bornes : on n'applique que ce qui reste valide.
    const sansAcompte = validerChoix(type, { ...brutPartenaire, mode: "integral" }, config).choix;
    if (sansAcompte) resultat = { ...resultat, ...sansAcompte, source: "partenaire", politiqueAnnulation: null };
  }

  if (resultat.mode !== "acompte" && type === "piece" && Number(piece?.depositPercent) > 0) {
    const b = bornesDe(config, "piece");
    const echeance = Array.isArray(b.echeancesSolde) && b.echeancesSolde.includes("avant_debut") ? "avant_debut" : b.echeancesSolde?.[0];
    const ok = validerChoix("piece", { mode: "acompte", acomptePct: Number(piece.depositPercent), echeanceSolde: echeance, joursAvantDebut: 0 }, config).choix;
    if (ok) resultat = { ...resultat, ...ok, conditionsParticulieres: resultat.conditionsParticulieres, source: "annonce", politiqueAnnulation: null };
  }

  if (resultat.mode === "acompte" && montantTotal != null) {
    const b = bornesDe(config, type);
    // Montant dans la devise de la réservation (lot 3b-2) : arrondi à son
    // unité. Le plancher `acompteMinUSD` est en dollars : il ne s'applique
    // qu'à une réservation en USD — jamais converti.
    const d = String(devise || "USD").toUpperCase();
    const brut = arrondirLocal(montantTotal * resultat.acomptePct / 100, d);
    const plancher = d === "USD" ? Number(b.acompteMinUSD || 0) : 0;
    resultat.acompteMontant = Math.min(Math.max(brut, plancher), arrondirLocal(montantTotal, d));
  }

  // Politique d'annulation : copiée EN ENTIER (pas une référence).
  const code = brutPartenaire?.politiqueAnnulation;
  const pol = code ? politiqueDe(config, code) : null;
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
