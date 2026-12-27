// Lignes des modalités de paiement présentées au client (2026-12-27).
// Module pur (sans base de données) pour que le site puisse vérifier, dans
// ses tests, que chaque ligne recomposée depuis son code est identique au
// texte français ; réexporté par server/services/payment/modalites.js.
import { ligne, complement, textes, details } from "./bonASavoir.js";

/**
 * Lignes des modalités, chacune avec son texte français (`fr`) ET un code
 * traduisible par le site (2026-12-27, voir server/utils/bonASavoir.js).
 * Les conditions particulières (texte du partenaire) passent telles quelles ;
 * l'annulation porte le code de la politique (`ann.<code>` côté site).
 */
export function lignesModalites(m, { devise = "USD", montant = (x) => `${x} ${devise}` } = {}) {
  const lignes = [];
  if (!m || m.mode !== "acompte") lignes.push(ligne("mod.integral", null, "Paiement intégral."));
  else lignes.push(ligneAcompte(m, montant));
  if (m?.conditionsParticulieres) {
    lignes.push(ligne("mod.conditions", { texte: m.conditionsParticulieres }, `Conditions particulières : ${m.conditionsParticulieres}`));
  }
  const pol = m?.politiqueAnnulation;
  if (pol?.libelle) {
    lignes.push(ligne("mod.annulation", { ann: pol.code || "", libelle: pol.libelle }, `Annulation : ${pol.libelle}.`));
  }
  return lignes;
}

/** Texte des modalités, tel que présenté au client avant confirmation. */
export const resumeModalites = (m, opts) => textes(lignesModalites(m, opts));

const ECHEANCES_FR = {
  avant_debut: "avant le début",
  au_debut: "au début de la prestation",
  a_la_fin: "à la fin de la prestation",
};

function ligneAcompte(m, montant) {
  const j = m.echeanceSolde === "avant_debut" && m.joursAvantDebut ? m.joursAvantDebut : null;
  const echeance = j ? `au plus tard ${j} jour(s) avant le début` : (ECHEANCES_FR[m.echeanceSolde] || "selon les conditions du partenaire");
  const codeSolde = j ? "mod.solde.avant_debut_j" : (ECHEANCES_FR[m.echeanceSolde] ? `mod.solde.${m.echeanceSolde}` : "mod.solde.partenaire");
  const avecMontant = m.acompteMontant != null;
  const tete = avecMontant
    ? ligne("mod.acompteMontant", { pct: m.acomptePct, montant: montant(m.acompteMontant) }, "")
    : ligne("mod.acompte", { pct: m.acomptePct }, "");
  const fr = `Acompte de ${m.acomptePct} %${avecMontant ? ` (${montant(m.acompteMontant)})` : ""} à la réservation ; solde ${echeance}.`;
  return { ...tete, fr, plus: [complement(codeSolde, j ? { n: j } : null)] };
}

/** Aperçu sous les deux formes : textes français et codes (même ordre). */
export const textesEtDetails = (lignes) => (lignes ? { textes: textes(lignes), detail: details(lignes) } : null);
