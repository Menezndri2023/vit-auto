// ══════════════════════════════════════════════════════════════════════════════
// OFFRE PARTENAIRE (Partenaire Fondateur) — ouverte ou fermée (2026-12-11)
//
// Décision de l'exploitant : l'offre se ferme AUTOMATIQUEMENT à sa date de fin
// (30/06/2027 par défaut) ; un interrupteur, réservé à l'admin général, la
// ferme plus tôt ou la reconduit (nouvelle date). Fermée, elle n'est plus
// proposée : on ne peut plus CRÉER de dossier. Les dossiers déjà commencés
// peuvent être menés à leur terme, et les fondateurs signés gardent leurs
// douze mois (services/fondateur.js).
// ══════════════════════════════════════════════════════════════════════════════
import PricingConfig from "../models/PricingConfig.js";
import { DEFAULT_PRICING_CONFIG } from "../config/defaultPricingConfig.js";

export class OffreError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const DEFAUT = DEFAULT_PRICING_CONFIG.offreFondateur;

/** État de l'offre à l'instant `now`. */
export async function etatOffre(now = new Date()) {
  const cfg = await PricingConfig.findOne({ key: "global" }).select("offreFondateur").lean();
  const o = { ...DEFAUT, ...(cfg?.offreFondateur || {}) };
  const finInscriptions = new Date(o.finInscriptions || DEFAUT.finInscriptions);
  const fermeeManuellement = o.ouverte === false;
  const echue = now.getTime() > finInscriptions.getTime();
  return {
    ouverte: !fermeeManuellement && !echue,
    finInscriptions,
    raison: fermeeManuellement ? "fermee" : echue ? "echue" : null,
  };
}

export const MESSAGE_OFFRE_FERMEE =
  "L'Offre Partenaire Fondateur est terminée. Vous pouvez continuer gratuitement ou vous abonner à l'Espace Pro.";

/**
 * Interrupteur de l'admin général : fermer (`ouverte: false`), rouvrir ou
 * reconduire (`ouverte: true` + nouvelle date de fin, dans le futur).
 */
export async function modifierOffre({ ouverte, finInscriptions } = {}, now = new Date()) {
  if (typeof ouverte !== "boolean") throw new OffreError(400, "Indiquez si l'offre est ouverte ou fermée.");
  const $set = { "offreFondateur.ouverte": ouverte };
  if (finInscriptions != null && finInscriptions !== "") {
    const d = new Date(finInscriptions);
    if (Number.isNaN(d.getTime())) throw new OffreError(400, "Date de fin invalide.");
    // Une date saisie « jj/mm/aaaa » vaut jusqu'à la fin de ce jour.
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(finInscriptions))) d.setUTCHours(23, 59, 59, 0);
    if (ouverte && d.getTime() <= now.getTime()) throw new OffreError(400, "Pour rouvrir l'offre, choisissez une date de fin à venir.");
    $set["offreFondateur.finInscriptions"] = d;
  } else if (ouverte) {
    const actuel = await etatOffre(now);
    if (actuel.raison === "echue") throw new OffreError(400, "La date de fin est passée : indiquez une nouvelle date pour reconduire l'offre.");
  }
  await PricingConfig.updateOne({ key: "global" }, { $set }, { upsert: true });
  return etatOffre(now);
}
