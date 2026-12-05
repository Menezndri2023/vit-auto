import CountryConfig from "../models/CountryConfig.js";
import { codePays, DESTINATIONS } from "../constants/dossierImport.js";
import { facteurEntre } from "./prixAnnonce.js";
import { arrondirLocal } from "./montantLocal.js";

// ── Import-export dans la devise du client (lot 4c, exploitant 2026-12-03) ──
// « Zéro conversion », sauf pour l'import-export : le devis est rendu dans la
// devise du PAYS DE DESTINATION (celui de l'acheteur). Les frais qui y sont
// facturés (transit, port, livraison…) sont saisis dans cette devise par
// l'admin ; seuls le prix de l'exportateur et un fret coté dans une autre
// devise sont convertis, une seule fois, vers la devise du client.
//
// Les barèmes (ImportCostConfig) et les liaisons de fret (ShippingLaneRate)
// portent un champ `devise` ; vide = ancien format, montants en USD.

// Destinations dont la devise est connue même sans CountryConfig (barèmes
// amorcés par scripts/seedImportCostConfigs.js).
const DEVISE_DESTINATION = {
  MA: "MAD", CI: "XOF", SN: "XOF", BJ: "XOF", TG: "XOF", ML: "XOF", BF: "XOF", NE: "XOF",
  GN: "GNF", GH: "GHS", NG: "NGN", CM: "XAF", GA: "XAF", FR: "EUR", BE: "EUR",
};
const AUTRES_DESTINATIONS = [
  { code: "ML", nom: "Mali" }, { code: "GN", nom: "Guinée" }, { code: "GH", nom: "Ghana" },
  { code: "NG", nom: "Nigeria" }, { code: "BF", nom: "Burkina Faso" }, { code: "NE", nom: "Niger" },
  { code: "CM", nom: "Cameroun" }, { code: "GA", nom: "Gabon" }, { code: "FR", nom: "France" },
  { code: "BE", nom: "Belgique" },
];

const majuscule = (s) => String(s || "").trim().toUpperCase();
const echapper = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Devise d'un pays de destination donné par son nom libre (« Maroc »,
 * « Côte d'Ivoire ») ou son code ISO. null si le pays est inconnu : jamais
 * le dirham par défaut, un devis rendu dans la mauvaise devise serait faux.
 */
export async function deviseDestination(pays) {
  if (!pays) return null;
  const code = codePays(pays, [...DESTINATIONS, ...AUTRES_DESTINATIONS]) || (String(pays).trim().length === 2 ? majuscule(pays) : null);
  const conf = await CountryConfig.findOne(code
    ? { code }
    : { name: new RegExp(`^${echapper(String(pays).trim())}$`, "i") })
    .select("defaultCurrency").lean().catch(() => null);
  if (conf?.defaultCurrency) return majuscule(conf.defaultCurrency);
  return (code && DEVISE_DESTINATION[code]) || null;
}

/**
 * Devise du pays d'un utilisateur ou d'une transaction (lot 5b-2) : fiche pays,
 * sinon table des devises connues (CI → FCFA même sans fiche), sinon DH —
 * jamais le dollar par défaut.
 */
export async function deviseDuPaysConnu(pays) {
  return (await deviseDestination(pays).catch(() => null)) || "MAD";
}

/** Devise dans laquelle un barème ou une liaison est saisi (vide = ancien USD). */
export const deviseBareme = (doc) => majuscule(doc?.devise) || "USD";

export const CHAMPS_BAREME = ["transitFixedFee", "redevancesFixedFee", "portFeesFixed", "deliveryFixedFee", "defaultSeaFreight", "defaultInlandTransport"];
export const CHAMPS_LIAISON = ["seaFreight", "inlandTransport"];

/**
 * Anciens noms en …USD (renommés au lot 5b, étape 3d) reçus d'une page admin
 * restée ouverte → noms actuels. Modifie `body` sur place ; un nom actuel déjà
 * présent prime.
 */
export function nomsActuelsBareme(body) {
  if (!body || typeof body !== "object") return body;
  for (const c of [...CHAMPS_BAREME, ...CHAMPS_LIAISON]) {
    const ancien = `${c}USD`;
    if (!(ancien in body)) continue;
    if (body[c] === undefined) body[c] = body[ancien];
    delete body[ancien];
  }
  return body;
}

/**
 * Montants d'un barème ou d'une liaison ramenés dans la devise `cible`
 * (migration unique, ou liaison cotée dans une autre devise que le client).
 * → { $set } à appliquer, ou null si rien ne change. Lève TauxIndisponible
 * si la conversion est impossible.
 */
export async function conversionBareme(doc, champs, cible) {
  const de = deviseBareme(doc);
  const vers = majuscule(cible);
  if (!vers || (de === vers && doc?.devise)) return null;
  const f = await facteurEntre(de, vers);
  const $set = { devise: vers };
  for (const c of champs) {
    const v = doc?.[c];
    if (v != null && Number.isFinite(Number(v))) $set[c] = arrondirLocal(Number(v) * f, vers);
  }
  return $set;
}
