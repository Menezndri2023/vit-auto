// ── Mise à jour automatique des taux de change (2026-11-30) ─────────────────
//
// Les taux étaient saisis à la main dans Configuration métier › Devises et
// n'avaient pas bougé depuis le 23/07 : 27 % d'écart sur le cedi, 10 % sur le
// naira, 6,6 % sur le yuan des exportateurs. Chaque prix converti et chaque
// devis d'import en dépendent.
//
// Une fois par jour, on lit les taux de marché publiés (ExchangeRate-API,
// accès ouvert, sans clé, pivot USD comme notre modèle) et on met à jour
// chaque devise ACTIVE dont `autoUpdate` n'est pas à false.
//
// Garde-fous — un taux faux est pire qu'un taux vieux :
//   - une devise absente de la réponse, nulle ou non numérique est ignorée ;
//   - un saut de plus de ECART_MAX par rapport au taux actuel n'est PAS
//     appliqué : l'admin est prévenu et tranche à la main (une réponse
//     corrompue — décimale décalée, ×1000 — ne doit jamais passer en silence) ;
//   - un taux figé par l'admin (autoUpdate=false) n'est jamais touché ;
//   - interrupteur : TAUX_AUTO=off.
//
// Les montants saisis par les partenaires restent ceux qu'ils ont tapés
// (pricePerDayEntered…) : seule la conversion d'affichage suit le marché.
import ExchangeRate from "../models/ExchangeRate.js";
import logger from "../utils/logger.js";
import { avecVerrou } from "../utils/schedulerLock.js";
import { nonBloquant } from "../utils/nonBloquant.js";
import { notifyAdmins } from "../utils/notifyAdmins.js";

export const SOURCE_URL = "https://open.er-api.com/v6/latest/USD";
export const SOURCE_NOM = "ExchangeRate-API";
export const ECART_MAX = 0.4;           // 40 % : le cedi rattrapait 27 % au premier passage
const INTERVALLE_MIN_MS = 20 * 3600e3;  // pas deux passages en moins de 20 h
const TIMEOUT_MS = 15_000;

// Récupère les taux de marché. `fetchImpl` injectable pour les tests.
export async function lireTauxDeMarche(fetchImpl = globalThis.fetch) {
  const res = await fetchImpl(SOURCE_URL, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = await res.json();
  if (json?.result !== "success" || !json.rates || typeof json.rates !== "object") {
    throw new Error("réponse inattendue du fournisseur de taux");
  }
  const publieLe = json.time_last_update_unix ? new Date(json.time_last_update_unix * 1000) : new Date();
  return { rates: json.rates, publieLe };
}

// Arrondi à 6 chiffres significatifs : 10.0409 MAD, 8836.20 GNF, 0.914315 EUR.
const arrondi = (x) => Number(x.toPrecision(6));

// Applique les taux de marché aux devises éligibles. Retourne un bilan
// { ok, misesAJour[], ignorees[], suspectes[], erreur? }.
export async function synchroniserTauxDeChange({ force = false, fetchImpl, maintenant = new Date() } = {}) {
  if (String(process.env.TAUX_AUTO || "").toLowerCase() === "off") {
    return { ok: true, desactive: true, misesAJour: [], ignorees: [], suspectes: [] };
  }

  const devises = await ExchangeRate.find({ active: true, code: { $ne: "USD" }, autoUpdate: { $ne: false } }).lean();
  if (!devises.length) return { ok: true, misesAJour: [], ignorees: [], suspectes: [] };

  if (!force) {
    const derniere = devises.reduce((m, d) => (d.source && d.source !== "manuel" && d.updatedAt > m ? d.updatedAt : m), new Date(0));
    if (maintenant - derniere < INTERVALLE_MIN_MS) return { ok: true, tropTot: true, misesAJour: [], ignorees: [], suspectes: [] };
  }

  let marche;
  try {
    marche = await lireTauxDeMarche(fetchImpl);
  } catch (err) {
    logger.warn(`[tauxDeChangeAuto] lecture impossible : ${err.message}`);
    return { ok: false, erreur: err.message, misesAJour: [], ignorees: [], suspectes: [] };
  }

  const misesAJour = [], ignorees = [], suspectes = [];
  for (const d of devises) {
    const brut = Number(marche.rates[d.code]);
    if (!Number.isFinite(brut) || brut <= 0) { ignorees.push(d.code); continue; }
    const nouveau = arrondi(brut);
    const ancien = Number(d.rateFromUSD) || 0;
    const ecart = ancien > 0 ? Math.abs(nouveau / ancien - 1) : 0;
    if (ancien > 0 && ecart > ECART_MAX) {
      suspectes.push({ code: d.code, ancien, propose: nouveau, ecartPourcent: Math.round(ecart * 1000) / 10 });
      continue;
    }
    // updateOne déclenche bien les timestamps (updatedAt) ; updatedBy null =
    // écriture du système, pas d'un admin.
    await ExchangeRate.updateOne({ _id: d._id }, { $set: { rateFromUSD: nouveau, source: SOURCE_NOM, sourceAt: marche.publieLe, updatedBy: null } });
    misesAJour.push({ code: d.code, ancien, nouveau });
  }

  if (suspectes.length) {
    // "dossier_admin" : à traiter, sans urgence — rejoint le récapitulatif
    // quotidien ; le taux en place continue de s'appliquer entre-temps.
    await notifyAdmins(
      "dossier_admin",
      "Taux de change à vérifier",
      `Variation trop forte, taux non appliqué : ${suspectes.map((s) => `${s.code} ${s.ancien} → ${s.propose} (${s.ecartPourcent} %)`).join(", ")}. À confirmer dans Configuration métier › Devises.`,
      "/admin?tab=business_config",
    ).catch(nonBloquant("tauxDeChangeAuto.notifyAdmins"));
  }
  logger.info(`[tauxDeChangeAuto] ${misesAJour.length} taux mis à jour, ${suspectes.length} suspect(s), ${ignorees.length} ignoré(s)`);
  return { ok: true, publieLe: marche.publieLe, misesAJour, ignorees, suspectes };
}

let _interval = null;
// Toutes les 6 h ; un passage réel au plus toutes les 20 h (voir
// INTERVALLE_MIN_MS) — un redémarrage du serveur ne refait donc pas l'appel.
export function startTauxDeChangeAuto() {
  if (_interval) return;
  const cycle = () => avecVerrou("tauxDeChangeAuto", 2 * 60 * 1000, () => synchroniserTauxDeChange()).catch(nonBloquant("tauxDeChangeAuto"));
  setTimeout(cycle, 4 * 60 * 1000);
  _interval = setInterval(cycle, 6 * 60 * 60 * 1000);
}
