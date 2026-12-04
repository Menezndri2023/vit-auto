import { getConfig } from "../services/pricingEngine.js";
import { GRILLES_PAYS_DEPART } from "../config/defaultPricingConfig.js";
import { deviseDestination } from "./deviseImport.js";

// ── Tarifs VIT AUTO de l'accompagnement import (lot 4c-2) ───────────────────
// Exploitant, 2026-12-04 : packs et inspections à prix FIXE par pays, dans la
// devise du pays de destination du client (PricingConfig.grillesPays.X
// .importAssist) — jamais convertis d'un prix en dollars. Repli : le pays,
// sinon un pays de même devise (Sénégal, Bénin, Togo → Côte d'Ivoire), sinon
// le Maroc. Grilles de départ tant que l'admin n'a rien enregistré.

const objet = (g) => (g instanceof Map ? Object.fromEntries(g) : (g || {}));
const complete = (g) => g?.importAssist && g.importAssist.Silver != null;

function choisir(grilles, code, devise) {
  if (complete(grilles[code])) return { pays: code, ...grilles[code] };
  const meme = devise && Object.entries(grilles).find(([, g]) => String(g?.devise || "").toUpperCase() === devise && complete(g));
  if (meme) return { pays: meme[0], ...meme[1] };
  return complete(grilles.MA) ? { pays: "MA", ...grilles.MA } : null;
}

/**
 * Tarifs d'un pays de destination (code ISO ou nom) :
 * → { pays, devise, packs: { Silver, Gold, Platinum, Executive: null }, inspections: { standard, premium, expertise },
 *     credit: { min, max } (frais de dossier du crédit auto, lot 5a) }
 */
export async function tarifsImport(pays) {
  const code = String(pays || "").trim().toUpperCase();
  const devise = await deviseDestination(pays);
  const config = await getConfig().catch(() => null);
  const g = choisir(objet(config?.grillesPays), code, devise) || choisir(GRILLES_PAYS_DEPART, code, devise);
  const a = g.importAssist;
  return {
    pays: g.pays,
    devise: String(g.devise).toUpperCase(),
    packs: { Silver: a.Silver, Gold: a.Gold, Platinum: a.Platinum, Executive: null },
    inspections: { standard: a.standard, premium: a.premium, expertise: a.expertise },
    credit: { min: a.creditMin ?? null, max: a.creditMax ?? null },
  };
}

/**
 * Migration unique d'un dossier encore en USD vers la devise de son pays de
 * destination (lot 4c-2). `f` = facteur USD → devise cible.
 *  - pack à régler à l'ancien prix catalogue → prix de la grille du pays ;
 *    autre montant à régler → converti. Pack déjà déclaré ou réglé : laissé
 *    tel quel (il est rattaché à un règlement enregistré dans sa devise).
 *  - inspection à l'ancien prix catalogue → prix de la grille ; sinon converti.
 *  - devis, assurance, financement, budget : convertis, arrondis à l'unité.
 * → { $set } ou null si le dossier n'est pas en USD.
 */
export function conversionDossier(d, tarifs, f, { arrondir, PACKS, FORMULES_INSPECTION }) {
  const usd = (v) => String(v || "USD").toUpperCase() === "USD";
  if (!usd(d?.devis?.devise)) return null;
  const cible = tarifs.devise;
  const c = (v) => (v == null || !Number.isFinite(Number(v)) ? v ?? null : arrondir(Number(v) * f, cible));
  const $set = { "devis.devise": cible };

  // Pack
  let prixPack = null;
  if (d.pack?.statut === "a_regler" && usd(d.pack.devise)) {
    const ancien = PACKS[d.pack.code]?.prix;
    prixPack = d.pack.prix != null && ancien != null && Number(d.pack.prix) === ancien
      ? (tarifs.packs[d.pack.code] ?? c(d.pack.prix))
      : c(d.pack.prix);
    $set["pack.prix"] = prixPack;
    $set["pack.devise"] = cible;
  } else if (d.pack && !d.pack.code && usd(d.pack.devise) && d.pack.prix == null) {
    $set["pack.devise"] = cible;
  }

  // Inspection
  let prixInspection = null;
  if (d.inspection?.prix != null) {
    const ancien = FORMULES_INSPECTION[d.inspection.formule]?.prix;
    prixInspection = Number(d.inspection.prix) === 0 ? 0
      : (ancien != null && Number(d.inspection.prix) === ancien ? (tarifs.inspections[d.inspection.formule] ?? c(d.inspection.prix)) : c(d.inspection.prix));
    $set["inspection.prix"] = prixInspection;
  }

  // Devis : lignes de la grille reprises à l'identique de leur poste.
  const lignes = (d.devis?.lignes || []).map((l) => {
    const montant = l.cle === "inspection" && prixInspection != null ? prixInspection
      : l.cle === "pack" && prixPack != null ? prixPack
      : c(l.montant);
    return { ...l, montant };
  });
  $set["devis.lignes"] = lignes;
  $set["devis.total"] = d.devis?.total == null && !lignes.length ? null : arrondir(lignes.reduce((s, l) => s + (Number(l.montant) || 0), 0), cible);

  // Assurance et financement
  if (usd(d.assurance?.devise)) {
    $set["assurance.devise"] = cible;
    for (const k of ["valeurAssuree", "prime"]) if (d.assurance?.[k] != null) $set[`assurance.${k}`] = c(d.assurance[k]);
  }
  if (usd(d.financement?.devise)) {
    $set["financement.devise"] = cible;
    for (const k of ["montantDemande", "apport", "revenusMensuels", "montantAccorde", "mensualite", "fraisDossier"]) {
      if (d.financement?.[k] != null) $set[`financement.${k}`] = c(d.financement[k]);
    }
  }
  if (usd(d.budget?.devise)) {
    $set["budget.devise"] = cible;
    if (d.budget?.montant != null) $set["budget.montant"] = c(d.budget.montant);
  }
  return $set;
}
