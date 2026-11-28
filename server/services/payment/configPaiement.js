// Contrôle des réglages de paiement saisis par l'exploitant (paiement, lot 7 —
// 2026-11-28) : bornes d'acompte, modèles de politique d'annulation, table
// d'activation par pays (sections PricingConfig modalitesPaiement,
// politiquesAnnulation, activationPaiement).
//
// Le schéma Mongoose ne vérifie que chaque valeur isolée ; ici on vérifie la
// cohérence de l'ensemble (minimum ≤ maximum, codes uniques, paliers
// distincts…) et on renvoie des messages lisibles au lieu d'une erreur 500.
// Rien n'est complété d'office : une valeur vide reste « non fixée » (null).
import { ECHEANCES_SOLDE } from "../../models/PricingConfig.js";
import PartnerBusiness from "../../models/PartnerBusiness.js";
import { SERVICES_MODALITES } from "./modalites.js";

export const SECTIONS_PAIEMENT = ["modalitesPaiement", "politiquesAnnulation", "activationPaiement"];
// Noms déclarés par les fournisseurs (capacites.nom) ; ChariPay est prévu (lot 4).
export const NOMS_PRESTATAIRES = ["stripe", "wave", "orange_money", "paydunya", "charipay"];

const LIBELLES_SERVICES = { location: "Location", chauffeur: "Chauffeur", activite: "Activités", piece: "Pièces" };
const CAS_POURCENTAGE = [
  ["partenaire", "annulation par le partenaire"],
  ["vitauto", "annulation par VIT AUTO"],
  ["indisponibilite", "service indisponible"],
  ["prestationCommencee", "prestation commencée"],
  ["soldeImpaye", "solde impayé"],
];

/** "" / null / undefined → null ; sinon nombre (NaN si illisible). */
const nombreOuNull = (v) => (v === "" || v == null ? null : Number(v));

function bornesService(nom, brut, erreurs) {
  const b = brut || {};
  const out = {
    acompteMinPct: nombreOuNull(b.acompteMinPct),
    acompteMaxPct: nombreOuNull(b.acompteMaxPct),
    acompteMinUSD: nombreOuNull(b.acompteMinUSD),
    echeancesSolde: Array.isArray(b.echeancesSolde) ? [...new Set(b.echeancesSolde)] : [],
    joursAvantDebutMax: nombreOuNull(b.joursAvantDebutMax),
  };
  const lib = LIBELLES_SERVICES[nom];
  for (const k of ["acompteMinPct", "acompteMaxPct"]) {
    if (out[k] != null && (!Number.isFinite(out[k]) || out[k] < 1 || out[k] > 100)) erreurs.push(`${lib} : l'acompte doit être un pourcentage entre 1 et 100.`);
  }
  if (out.acompteMinPct != null && out.acompteMaxPct != null && out.acompteMinPct > out.acompteMaxPct) {
    erreurs.push(`${lib} : l'acompte minimal dépasse l'acompte maximal.`);
  }
  if ((out.acompteMinPct == null) !== (out.acompteMaxPct == null)) {
    erreurs.push(`${lib} : fixez à la fois l'acompte minimal et l'acompte maximal, ou aucun des deux.`);
  }
  if (out.acompteMinUSD != null && (!Number.isFinite(out.acompteMinUSD) || out.acompteMinUSD < 0)) erreurs.push(`${lib} : montant minimal invalide.`);
  if (out.joursAvantDebutMax != null && (!Number.isInteger(out.joursAvantDebutMax) || out.joursAvantDebutMax < 0)) erreurs.push(`${lib} : délai maximal avant le début invalide (nombre entier de jours).`);
  const inconnues = out.echeancesSolde.filter((e) => !ECHEANCES_SOLDE.includes(e));
  if (inconnues.length) erreurs.push(`${lib} : moment du solde inconnu (${inconnues.join(", ")}).`);
  if (out.acompteMinPct != null && !out.echeancesSolde.length) erreurs.push(`${lib} : indiquez au moins un moment autorisé pour le solde.`);
  return out;
}

function politique(brut, i, erreurs) {
  const p = brut || {};
  const nom = p.libelle ? `« ${String(p.libelle).trim()} »` : `n° ${i + 1}`;
  const out = {
    code: String(p.code || "").trim(),
    libelle: String(p.libelle || "").trim(),
    description: p.description ? String(p.description).trim().slice(0, 1000) : null,
    client: [],
    fraisServiceRemboursables: p.fraisServiceRemboursables === true ? true : p.fraisServiceRemboursables === false ? false : null,
    actif: p.actif !== false,
  };
  if (!/^[a-z0-9_-]{2,40}$/.test(out.code)) erreurs.push(`Politique ${nom} : code requis (2 à 40 caractères : minuscules, chiffres, - ou _).`);
  if (!out.libelle || out.libelle.length > 120) erreurs.push(`Politique ${nom} : libellé requis (120 caractères au plus).`);
  const pct = (v) => Number.isFinite(v) && v >= 0 && v <= 100;
  for (const [k, lib] of CAS_POURCENTAGE) {
    out[k] = nombreOuNull(p[k]);
    if (out[k] != null && !pct(out[k])) erreurs.push(`Politique ${nom} : ${lib} — pourcentage entre 0 et 100.`);
  }
  const vus = new Set();
  for (const palier of Array.isArray(p.client) ? p.client : []) {
    const h = nombreOuNull(palier?.heuresAvantDebutMin);
    const r = nombreOuNull(palier?.remboursementPct);
    if (h == null && r == null) continue; // ligne vide du formulaire
    if (h == null || !Number.isFinite(h) || h < 0) { erreurs.push(`Politique ${nom} : palier client — nombre d'heures invalide.`); continue; }
    if (r == null || !pct(r)) { erreurs.push(`Politique ${nom} : palier client — pourcentage entre 0 et 100.`); continue; }
    if (vus.has(h)) erreurs.push(`Politique ${nom} : deux paliers client à ${h} h.`);
    vus.add(h);
    out.client.push({ heuresAvantDebutMin: h, remboursementPct: r });
  }
  out.client.sort((a, b) => b.heuresAvantDebutMin - a.heuresAvantDebutMin);
  return out;
}

/**
 * Valide et normalise une section de paiement.
 * @returns {Promise<{ valeur?: object, erreurs: string[] }>}
 */
export async function validerSectionPaiement(section, brut, configActuelle) {
  const erreurs = [];
  const body = brut && typeof brut === "object" ? brut : {};

  if (section === "modalitesPaiement") {
    const parService = {};
    for (const s of SERVICES_MODALITES) parService[s] = bornesService(s, body.parService?.[s], erreurs);
    return erreurs.length ? { erreurs } : { valeur: { acomptesAutorises: body.acomptesAutorises === true, parService }, erreurs };
  }

  if (section === "politiquesAnnulation") {
    const modeles = (Array.isArray(body.modeles) ? body.modeles : []).map((p, i) => politique(p, i, erreurs));
    const codes = modeles.map((m) => m.code);
    const doublons = codes.filter((c, i) => c && codes.indexOf(c) !== i);
    if (doublons.length) erreurs.push(`Code de politique en double : ${[...new Set(doublons)].join(", ")}.`);
    // Une politique choisie par un partenaire ne se supprime pas : on la
    // désactive (les réservations passées en gardent de toute façon une copie).
    const retires = (configActuelle?.politiquesAnnulation?.modeles || []).map((m) => m.code).filter((c) => !codes.includes(c));
    if (retires.length) {
      const champs = SERVICES_MODALITES.map((s) => ({ [`modalitesPaiement.${s}.politiqueAnnulation`]: { $in: retires } }));
      const utilisees = await PartnerBusiness.find({ $or: champs }).select("modalitesPaiement").lean();
      const enUsage = retires.filter((c) => utilisees.some((b) => SERVICES_MODALITES.some((s) => b.modalitesPaiement?.[s]?.politiqueAnnulation === c)));
      if (enUsage.length) erreurs.push(`Politique choisie par des partenaires, à désactiver plutôt qu'à supprimer : ${enUsage.join(", ")}.`);
    }
    return erreurs.length ? { erreurs } : { valeur: { modeles }, erreurs };
  }

  if (section === "activationPaiement") {
    const parPays = {};
    for (const [pays, liste] of Object.entries(body.parPays || {})) {
      const code = String(pays).trim().toUpperCase();
      if (!/^[A-Z]{2}$/.test(code)) { erreurs.push(`Code pays invalide : « ${pays} » (deux lettres, ex. MA).`); continue; }
      const noms = [...new Set((Array.isArray(liste) ? liste : []).map(String))];
      const inconnus = noms.filter((n) => !NOMS_PRESTATAIRES.includes(n));
      if (inconnus.length) erreurs.push(`${code} : prestataire inconnu (${inconnus.join(", ")}).`);
      parPays[code] = noms;
    }
    return erreurs.length ? { erreurs } : { valeur: { parPays }, erreurs };
  }

  return { erreurs: ["Section de paiement inconnue."] };
}
