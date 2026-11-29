// Contrôle des réglages financiers saisis par l'exploitant (référentiel
// financier v1.0 du 2026-11-28) : coordonnées de virement de VIT GLOBAL et
// calendrier des relances de factures. Même principe que
// services/payment/configPaiement.js : rien n'est complété d'office, une
// valeur vide reste « non fixée » (null), un réglage incohérent est refusé
// avec un message lisible.
import PricingConfig from "../../models/PricingConfig.js";

export const SECTIONS_FINANCE = ["coordonneesBancaires", "relancesFactures"];

// Plafond des relances après échéance : politique d'envoi du projet (au plus
// trois relances pour un même sujet, 2026-09-24).
export const MAX_RELANCES_PLAFOND = 3;

const texte = (v, max) => {
  if (v == null) return null;
  const t = String(v).trim().replace(/\s+/g, " ");
  return t ? t.slice(0, max) : null;
};
const texteLong = (v, max) => {
  if (v == null) return null;
  const t = String(v).trim();
  return t ? t.slice(0, max) : null;
};
const entierOuNull = (v) => (v === "" || v == null ? null : Number(v));

export function validerSectionFinance(section, brut) {
  const erreurs = [];
  const b = brut && typeof brut === "object" ? brut : {};

  if (section === "coordonneesBancaires") {
    const valeur = {
      beneficiaire: texte(b.beneficiaire, 160),
      banque:       texte(b.banque, 160),
      rib:          texte(b.rib, 60),
      iban:         texte(b.iban, 60),
      bic:          texte(b.bic, 20),
      devises:      [...new Set((Array.isArray(b.devises) ? b.devises : []).map((d) => String(d).trim().toUpperCase()).filter(Boolean))],
      instructions: texteLong(b.instructions, 1000),
      contact:      texte(b.contact, 200),
    };
    if (valeur.rib && !/^[0-9 ]{10,40}$/.test(valeur.rib)) erreurs.push("RIB : chiffres et espaces seulement (10 à 40 caractères).");
    if (valeur.iban) {
      valeur.iban = valeur.iban.replace(/\s+/g, "").toUpperCase();
      if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]{10,30}$/.test(valeur.iban)) erreurs.push("IBAN illisible : deux lettres du pays, deux chiffres de contrôle, puis le numéro.");
    }
    if (valeur.bic) {
      valeur.bic = valeur.bic.replace(/\s+/g, "").toUpperCase();
      if (!/^[A-Z0-9]{8}([A-Z0-9]{3})?$/.test(valeur.bic)) erreurs.push("BIC/SWIFT : 8 ou 11 caractères.");
    }
    const devisesInvalides = valeur.devises.filter((d) => !/^[A-Z]{3}$/.test(d));
    if (devisesInvalides.length) erreurs.push(`Devise invalide : ${devisesInvalides.join(", ")} (code à trois lettres, ex. MAD).`);
    // Une coordonnée à moitié saisie afficherait au partenaire un virement
    // impossible : bénéficiaire, banque, un numéro de compte et une devise vont ensemble.
    const commence = valeur.beneficiaire || valeur.banque || valeur.rib || valeur.iban;
    if (commence) {
      if (!valeur.beneficiaire) erreurs.push("Indiquez le nom du bénéficiaire.");
      if (!valeur.banque) erreurs.push("Indiquez le nom de la banque.");
      if (!valeur.rib && !valeur.iban) erreurs.push("Indiquez un RIB ou un IBAN.");
      if (!valeur.devises.length) erreurs.push("Indiquez au moins une devise acceptée sur ce compte.");
    }
    return erreurs.length ? { erreurs } : { valeur, erreurs };
  }

  if (section === "relancesFactures") {
    const valeur = {
      actif: b.actif === true,
      joursAvantEcheance:        entierOuNull(b.joursAvantEcheance),
      premiereRelanceJoursApres: entierOuNull(b.premiereRelanceJoursApres),
      frequenceJours:            entierOuNull(b.frequenceJours),
      maxRelances:               entierOuNull(b.maxRelances),
    };
    const entier = (v, min) => Number.isInteger(v) && v >= min;
    if (valeur.joursAvantEcheance != null && !entier(valeur.joursAvantEcheance, 0)) erreurs.push("Rappel avant échéance : nombre entier de jours (0 ou plus).");
    if (valeur.premiereRelanceJoursApres != null && !entier(valeur.premiereRelanceJoursApres, 0)) erreurs.push("Première relance : nombre entier de jours après l'échéance (0 ou plus).");
    if (valeur.frequenceJours != null && !entier(valeur.frequenceJours, 1)) erreurs.push("Fréquence des relances suivantes : nombre entier de jours (1 ou plus).");
    if (valeur.maxRelances != null && (!entier(valeur.maxRelances, 1) || valeur.maxRelances > MAX_RELANCES_PLAFOND)) {
      erreurs.push(`Nombre de relances après échéance : entre 1 et ${MAX_RELANCES_PLAFOND}.`);
    }
    if (valeur.frequenceJours != null && valeur.premiereRelanceJoursApres == null) erreurs.push("Fixez la première relance avant la fréquence des suivantes.");
    if (valeur.actif && valeur.joursAvantEcheance == null && valeur.premiereRelanceJoursApres == null) {
      erreurs.push("Relances activées sans aucun délai : fixez le rappel avant échéance ou la première relance.");
    }
    return erreurs.length ? { erreurs } : { valeur, erreurs };
  }

  return { erreurs: ["Section financière inconnue."] };
}

/** Coordonnées de virement en vigueur, et si elles sont utilisables. */
export async function coordonneesBancaires() {
  const config = await PricingConfig.findOne({ key: "global" }).select("coordonneesBancaires").lean();
  const c = config?.coordonneesBancaires || {};
  const renseignees = Boolean(c.beneficiaire && c.banque && (c.rib || c.iban) && c.devises?.length);
  return {
    renseignees,
    beneficiaire: c.beneficiaire || null,
    banque: c.banque || null,
    rib: c.rib || null,
    iban: c.iban || null,
    bic: c.bic || null,
    devises: c.devises || [],
    instructions: c.instructions || null,
    contact: c.contact || null,
  };
}

export async function reglagesRelances() {
  const config = await PricingConfig.findOne({ key: "global" }).select("relancesFactures").lean();
  return { actif: false, joursAvantEcheance: null, premiereRelanceJoursApres: null, frequenceJours: null, maxRelances: null, ...(config?.relancesFactures || {}) };
}
