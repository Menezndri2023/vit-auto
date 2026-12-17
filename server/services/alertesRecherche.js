// ── Alertes de recherche (lot 4, exploitant 2026-12-17) ─────────────────────
//
// Une fois par heure, sous verrou : pour chaque alerte active qui n'a rien
// envoyé depuis 24 h, on cherche les véhicules publiés depuis sa dernière
// vérification et qui correspondent à ses critères — mêmes règles que le
// filtre du catalogue (Catalogue.jsx). S'il y en a, UNE notification part :
// l'application, et l'e-mail par le hook de models/Notification.js (qui
// respecte la préférence « e-mails de rappel », les comptes de test,
// supprimés ou bloqués). Au plus un envoi par alerte et par jour.
import AlerteRecherche from "../models/AlerteRecherche.js";
import Vehicle from "../models/Vehicle.js";
import Notification from "../models/Notification.js";
import { idsPartenairesInjoignables } from "../utils/comptesDeTest.js";
import { avecVerrou } from "../utils/schedulerLock.js";
import { nonBloquant } from "../utils/nonBloquant.js";
import logger from "../utils/logger.js";

const JOUR = 864e5;
const MAX_TITRES = 5;
const appUrl = () => (process.env.APP_URL || "https://vit-auto.com").replace(/\/$/, "");

/** Même règle que le filtre du catalogue, critère par critère. */
export function correspond(v, c) {
  if (!v || !c) return false;
  if ((c.mode === "Louer" ? "location" : "vente") !== v.type) return false;
  if (c.country && v.country && v.country !== c.country) return false;
  if (c.vehicleType && v.vehicleType !== c.vehicleType) return false;
  if (c.etat === "Neuf" && v.etat !== "Neuf") return false;
  if (c.etat === "Occasion" && (!v.etat || v.etat === "Neuf")) return false;
  const q = (c.lieu || "").trim().toLowerCase();
  if (q) {
    const champs = [v.title, v.description, v.ville, v.adresse, v.marque].map((x) => String(x || "").toLowerCase());
    if (!champs.some((x) => x.includes(q))) return false;
  }
  return true;
}

/** Lien du catalogue qui rejoue la recherche de l'alerte. */
export function lienCatalogue(c) {
  const p = new URLSearchParams({ mode: c.mode });
  if (c.lieu) p.set("location", c.lieu);
  if (c.vehicleType) p.set("type", c.vehicleType);
  if (c.etat) p.set("etat", c.etat);
  return `/catalogue?${p.toString()}`;
}

/** Libellé lisible : « Louer · SUV · Marrakech ». */
export function libelleAlerte(c) {
  return [c.mode === "Louer" ? "Location" : "Achat", c.vehicleType, c.etat, c.lieu].filter(Boolean).join(" · ");
}

// Publiée depuis `depuis` : approuvée à cette date (historique), ou créée
// directement en ligne.
const publieeDepuis = (depuis) => ({
  status: "approved",
  $or: [
    { statusHistory: { $elemMatch: { status: "approved", changedAt: { $gt: depuis } } } },
    { createdAt: { $gt: depuis } },
  ],
});

export async function verifierAlertes(maintenant = new Date()) {
  const alertes = await AlerteRecherche.find({
    actif: true,
    $or: [{ dernierEnvoi: null }, { dernierEnvoi: { $lte: new Date(maintenant.getTime() - JOUR) } }],
  }).limit(2000);
  if (!alertes.length) return { envoyees: 0 };

  const injoignables = new Set((await idsPartenairesInjoignables()).map(String));
  let envoyees = 0;
  for (const a of alertes) {
    try {
      const filtre = { ...publieeDepuis(a.derniereVerification), type: a.criteres.mode === "Louer" ? "location" : "vente" };
      if (a.criteres.country) filtre.country = { $in: [a.criteres.country, null] };
      const candidats = await Vehicle.find(filtre)
        .select("title description ville adresse marque type country vehicleType etat owner")
        .sort({ createdAt: -1 }).limit(200).lean();
      const trouves = candidats.filter((v) =>
        correspond(v, a.criteres)
        && String(v.owner) !== String(a.user)
        && !injoignables.has(String(v.owner)));

      a.derniereVerification = maintenant;
      if (trouves.length) {
        const n = trouves.length;
        const titres = trouves.slice(0, MAX_TITRES).map((v) => `• ${v.title}${v.ville ? ` (${v.ville})` : ""}`).join("\n");
        const reste = n > MAX_TITRES ? `\n… et ${n - MAX_TITRES} autre${n - MAX_TITRES > 1 ? "s" : ""}.` : "";
        await Notification.create({
          user: a.user,
          type: "alerte_recherche",
          titre: `${n} nouvelle${n > 1 ? "s" : ""} annonce${n > 1 ? "s" : ""} pour votre alerte « ${a.libelle} »`,
          message: `${titres}${reste}\n\nNe plus recevoir cette alerte : ${appUrl()}/alertes/desabonner/${a.jeton}`,
          lien: lienCatalogue(a.criteres),
        });
        a.dernierEnvoi = maintenant;
        envoyees++;
      }
      await a.save();
    } catch (err) {
      logger.warn("alerte de recherche (non bloquant) :", err.message);
    }
  }
  if (envoyees) logger.info(`Alertes de recherche envoyées : ${envoyees}`);
  return { envoyees };
}

let _interval = null;
export function startAlertesRechercheScheduler() {
  if (_interval) return;
  const cycle = () => avecVerrou("alertesRecherche", 30 * 60 * 1000, () => verifierAlertes()).catch(nonBloquant("alertesRecherche"));
  setTimeout(cycle, 15 * 60 * 1000);
  _interval = setInterval(cycle, 60 * 60 * 1000);
  _interval.unref?.();
}
