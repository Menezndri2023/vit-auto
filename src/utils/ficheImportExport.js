// Miroir front de server/utils/ficheImportExport.js (fiche complète d'une
// annonce import-export, décisions de l'exploitant du 13/12/2026) : le
// formulaire signale les manques avant l'envoi, le serveur reste l'arbitre.
import { getIncoterm, isIncotermCompatible, lieuNommeIncoterm } from "../constants/incoterms";

export const VERSION_FICHE_IE = 2;
const TRANSPORTS_IE = ["maritime", "terrestre", "aerien", "multiple"];
const VIN_VALIDE = /^[A-Z0-9-]{5,20}$/;

const vide = (v) => v === undefined || v === null || (typeof v === "string" && !v.trim());
const listePorts = (v) => {
  const brut = Array.isArray(v) ? v : typeof v === "string" ? v.split(",") : [];
  return brut.map((p) => (typeof p === "string" ? p.trim() : "")).filter(Boolean);
};

/** @returns {{ field: string, message: string }[]} — même ordre que le serveur. */
export function controlerFicheIE(f = {}) {
  const erreurs = [];
  const err = (field, message) => erreurs.push({ field, message });

  if (vide(f.incoterm) || !getIncoterm(f.incoterm)) {
    err("incoterm", "Choisissez la règle de vente (Incoterm) : elle dit à l'acheteur ce que votre prix comprend.");
  } else {
    const lieu = lieuNommeIncoterm(f.incoterm);
    if (lieu === "depart" && vide(f.portDepart)) {
      err("portDepart", `Indiquez le lieu de départ nommé par l'Incoterm (ex : ${f.incoterm} Shanghai).`);
    }
    if (lieu === "arrivee" && !listePorts(f.portsArrivee).length) {
      err("portsArrivee", `Indiquez au moins un port d'arrivée desservi (ex : ${f.incoterm} Casablanca).`);
    }
  }
  if ((f.condition || "occasion") !== "neuf") {
    const km = Number(f.mileage);
    if (!Number.isFinite(km) || km <= 0 || km > 2_000_000) {
      err("mileage", "Indiquez le kilométrage (obligatoire sauf pour un véhicule neuf).");
    }
  }
  if (vide(f.estimatedDelay)) err("estimatedDelay", "Indiquez le délai de livraison estimé (ex : 30-45 jours).");
  if (!TRANSPORTS_IE.includes(f.shippingType)) {
    err("shippingType", "Choisissez le mode de transport : maritime, terrestre, aérien ou combiné.");
  } else if (f.incoterm && getIncoterm(f.incoterm) && !isIncotermCompatible(f.incoterm, f.shippingType)) {
    err("incoterm", "Cet Incoterm est réservé au transport maritime — choisissez FAS, FOB, CFR ou CIF, ou changez de mode de transport.");
  }
  if (!Array.isArray(f.exportDocumentsAvailable) || !f.exportDocumentsAvailable.filter((d) => !vide(d)).length) {
    err("exportDocumentsAvailable", "Indiquez au moins un document d'export fourni (facture, certificat d'origine, connaissement…).");
  }
  const vin = typeof f.vin === "string" ? f.vin.trim().toUpperCase().replace(/\s+/g, "") : "";
  if (!vin || !VIN_VALIDE.test(vin)) {
    err("vin", "Indiquez le numéro de châssis (VIN) : 5 à 20 caractères, lettres, chiffres ou tiret.");
  }
  return erreurs;
}
