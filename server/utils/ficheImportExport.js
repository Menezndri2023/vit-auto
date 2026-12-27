// Fiche complète d'une annonce import-export (décisions de l'exploitant, 13/12/2026).
//
// L'acheteur d'un véhicule à l'étranger paie avant de le voir. Il doit savoir,
// AVANT de s'engager : ce que le prix comprend (Incoterm et lieu nommé), l'usure
// du véhicule (kilométrage, sauf neuf), quand et comment il arrive (délai et mode
// de transport), et avec quels papiers (documents d'export, numéro de châssis).
//
// Ces champs ne sont EXIGÉS que si le formulaire annonce cette version de fiche
// (`ficheIE: 2`) : l'application iOS 1.1 déjà installée et les anciens appels
// continuent de publier, comme pour les autres pôles.

import { getIncoterm, isIncotermCompatible, lieuNommeIncoterm } from "../constants/incoterms.js";
import { ligne, complement, textes } from "./bonASavoir.js";

export const VERSION_FICHE_IE = 2;
export const TRANSPORTS_IE = ["maritime", "terrestre", "aerien", "multiple"];

const LIBELLES_TRANSPORT = {
  maritime: "maritime",
  terrestre: "terrestre",
  aerien: "aérien",
  multiple: "combiné (plusieurs modes)",
};

// Règle commune d'annulation des achats import-export (déjà appliquée par
// ieTransactionController.cancelTransaction) : libre jusqu'au paiement déclaré,
// puis la voie est la réclamation.
export const ANNULATION_IMPORT = {
  code: "commune_import",
  libelle:
    "Annulation possible sans frais jusqu'à la vérification de votre paiement. Une fois le paiement vérifié, un problème se règle par une réclamation suivie par VIT AUTO.",
};

const vide = (v) => v === undefined || v === null || (typeof v === "string" && !v.trim());

// Un numéro de châssis n'a pas toujours 17 caractères : les véhicules japonais
// de marché intérieur (très importés via les Émirats) portent un numéro de
// cadre du type « ZVW30-1234567 ». On accepte donc lettres, chiffres et tiret.
export function nettoyerVin(v) {
  if (typeof v !== "string") return null;
  const propre = v.trim().toUpperCase().replace(/\s+/g, "");
  return propre || null;
}
const VIN_VALIDE = /^[A-Z0-9-]{5,20}$/;

const listePorts = (v) => {
  const brut = Array.isArray(v) ? v : typeof v === "string" ? v.split(",") : [];
  return brut.map((p) => (typeof p === "string" ? p.trim() : "")).filter(Boolean);
};

/**
 * Contrôle la fiche sur les valeurs EFFECTIVES (corps de la requête complété
 * par l'annonce existante, pour une modification partielle).
 * @returns {{ field: string, message: string }[]}
 */
export function controlerFicheIE(body = {}, existant = null) {
  const val = (k) => (body[k] !== undefined ? body[k] : existant ? existant[k] : undefined);
  const erreurs = [];
  const err = (field, message) => erreurs.push({ field, message });

  const incoterm = val("incoterm");
  const transport = val("shippingType");
  if (vide(incoterm) || !getIncoterm(incoterm)) {
    err("incoterm", "Choisissez la règle de vente (Incoterm) : elle dit à l'acheteur ce que votre prix comprend.");
  } else {
    const lieu = lieuNommeIncoterm(incoterm);
    if (lieu === "depart" && vide(val("portDepart"))) {
      err("portDepart", `Indiquez le lieu de départ nommé par l'Incoterm (ex : ${incoterm} Shanghai).`);
    }
    if (lieu === "arrivee" && !listePorts(val("portsArrivee")).length) {
      err("portsArrivee", `Indiquez au moins un port d'arrivée desservi (ex : ${incoterm} Casablanca).`);
    }
  }

  const condition = val("condition") || "occasion";
  if (condition !== "neuf") {
    const km = Number(val("mileage"));
    if (!Number.isFinite(km) || km <= 0 || km > 2_000_000) {
      err("mileage", "Indiquez le kilométrage (obligatoire sauf pour un véhicule neuf).");
    }
  }

  if (vide(val("estimatedDelay"))) {
    err("estimatedDelay", "Indiquez le délai de livraison estimé (ex : 30-45 jours).");
  }
  if (!TRANSPORTS_IE.includes(transport)) {
    err("shippingType", "Choisissez le mode de transport : maritime, terrestre, aérien ou combiné.");
  } else if (incoterm && getIncoterm(incoterm) && !isIncotermCompatible(incoterm, transport)) {
    err("incoterm", "Cet Incoterm est réservé au transport maritime — choisissez FAS, FOB, CFR ou CIF, ou changez de mode de transport.");
  }

  const docs = val("exportDocumentsAvailable");
  if (!Array.isArray(docs) || !docs.filter((d) => !vide(d)).length) {
    err("exportDocumentsAvailable", "Indiquez au moins un document d'export fourni (facture, certificat d'origine, connaissement…).");
  }
  const vin = nettoyerVin(val("vin"));
  if (!vin || !VIN_VALIDE.test(vin)) {
    err("vin", "Indiquez le numéro de châssis (VIN) : 5 à 20 caractères, lettres, chiffres ou tiret.");
  }
  return erreurs;
}

/** Lignes « Bon à savoir » affichées à l'acheteur sur l'annonce publique. */
export function lignesBonASavoirIE(listing = {}) {
  const lignes = [];
  const inc = listing.incoterm ? getIncoterm(listing.incoterm) : null;
  if (inc) {
    const lieu = lieuNommeIncoterm(inc.code) === "arrivee"
      ? (listing.portsArrivee || []).join(", ")
      : listing.portDepart;
    lignes.push(ligne(lieu ? "ie.prixLieu" : "ie.prix", lieu ? { inc: inc.code, lieu } : { inc: inc.code },
      `Prix ${inc.code}${lieu ? ` ${lieu}` : ""} : ${inc.summary}`));
  }
  if (listing.condition !== "neuf" && Number(listing.mileage) > 0) {
    lignes.push(ligne("ie.km", { km: Number(listing.mileage) }, `Kilométrage déclaré : ${Number(listing.mileage).toLocaleString("fr-FR")} km.`));
  }
  if (listing.estimatedDelay || listing.shippingType) {
    const mode = LIBELLES_TRANSPORT[listing.shippingType];
    const plus = [];
    if (mode) plus.push(complement("ie.parTransport", { mode: listing.shippingType }));
    if (listing.estimatedDelay) plus.push(complement("ie.delai", { texte: listing.estimatedDelay }));
    plus.push(complement("ie.point"));
    lignes.push(ligne("ie.livraison", null,
      `Livraison${mode ? ` par transport ${mode}` : ""}${listing.estimatedDelay ? `, délai estimé : ${listing.estimatedDelay}` : ""}.`, plus));
  }
  const docs = (listing.exportDocumentsAvailable || []).filter(Boolean);
  if (docs.length) lignes.push(ligne("ie.docs", { texte: docs.join(", ") }, `Documents d'export fournis : ${docs.join(", ")}.`));
  if (listing.vin) lignes.push(ligne("ie.vin", { vin: listing.vin }, `Numéro de châssis communiqué : ${listing.vin}.`));
  return lignes;
}

export const bonASavoirIE = (listing = {}) => textes(lignesBonASavoirIE(listing));
